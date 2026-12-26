import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { randomBytes } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { documentError, textForStatus } from './document-view.mjs';
import { sharedHeader } from './shared-header.mjs';
import { documentCsp } from './csp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cookieName = 'vb_session';
const sessionLifetimeMs = 60 * 60 * 1000;
const maxBodyBytes = 16 * 1024;
const maxCredentialLength = 8192;
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function json(response, status, body, headers = {}) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  response.end(JSON.stringify(body));
}

function documentPath(pathname) {
  if (/^\/(?:assets|data|server|tests)\//.test(pathname) || pathname.startsWith('/.git/'))
    return false;
  const leaf = pathname.slice(pathname.lastIndexOf('/') + 1);
  return !leaf.includes('.') || leaf.endsWith('.html');
}

function sendDocumentError(request, response, status) {
  textForStatus(status);
  const body = documentError(status).replace('<!-- shared-header -->', sharedHeader('error'));
  response.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}

function cookie(value, secure, clear = false) {
  return `${cookieName}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${clear ? 0 : 3600}${clear ? '; Expires=Thu, 01 Jan 1970 00:00:00 GMT' : ''}${secure ? '; Secure' : ''}`;
}

function sessionToken(request) {
  const matches = (request.headers.cookie || '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${cookieName}=`));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(cookieName.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

async function bodyCredential(request) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(request.headers['content-type'] || '')) return null;
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) return null;
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
  if (
    !body ||
    Array.isArray(body) ||
    typeof body !== 'object' ||
    typeof body.credential !== 'string'
  )
    return null;
  const credential = body.credential;
  return credential.length > 0 && credential.length <= maxCredentialLength ? credential : null;
}

async function staticFile(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return json(response, 404, { error: 'Not found' });
  if (pathname.includes('\0') || pathname.includes('\\'))
    return json(response, 404, { error: 'Not found' });
  if (pathname === '/' || pathname === '/beranda/') {
    response.writeHead(302, { location: '/beranda' });
    return response.end();
  }
  const publicFiles = new Set([
    '/beranda',
    '/beranda/beranda.js',
    '/beranda/beranda.css',
    '/header.js',
    '/error.css',
    '/styles.css',
    '/demo-state.js',
    '/session.js',
    '/account-auth.js',
    '/login',
    '/login/',
    '/login/index.html',
    '/login/login.js',
    '/register',
    '/register/',
    '/register/index.html',
    '/register/register.js',
    '/data/course-catalog.json',
  ]);
  if (!publicFiles.has(pathname) && !/^\/assets\/[A-Za-z0-9._-]+$/.test(pathname))
    return documentPath(pathname)
      ? sendDocumentError(request, response, 404)
      : json(response, 404, { error: 'Not found' });
  const target = path.resolve(
    root,
    pathname === '/beranda' ? 'beranda/index.html' : `.${pathname}`,
  );
  if (target !== root && !target.startsWith(root + path.sep))
    return json(response, 404, { error: 'Not found' });
  try {
    const entry = await stat(target);
    if (entry.isDirectory() && !pathname.endsWith('/')) {
      response.writeHead(301, { location: pathname + '/' });
      return response.end();
    }
    const file = entry.isDirectory() ? path.join(target, 'index.html') : target;
    const actual = await realpath(file);
    if (!actual.startsWith(root + path.sep)) throw new Error('outside root');
    let data = await readFile(file);
    if (path.extname(file) === '.html') {
      const route = pathname === '/beranda' ? 'beranda' : 'account';
      data = Buffer.from(
        data.toString('utf8').replace('<!-- shared-header -->', sharedHeader(route)),
      );
    }
    response.writeHead(200, {
      'content-type': `${types[path.extname(file)] || 'application/octet-stream'}${['.html', '.js', '.json', '.css'].includes(path.extname(file)) ? '; charset=utf-8' : ''}`,
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch {
    if (!response.headersSent) {
      if (documentPath(pathname)) sendDocumentError(request, response, 404);
      else json(response, 404, { error: 'Not found' });
    } else response.end();
  }
}

// The runtime entrypoint owns the official verifier. This factory's verifier
// argument allows isolated HTTP tests to supply controlled results.
export function createAppServer({
  clientId,
  verifyCredential,
  secure = false,
  now = Date.now,
  documentFault,
}) {
  if (typeof clientId !== 'string' || !clientId.trim())
    throw new Error('GOOGLE_WEB_CLIENT_ID is required');
  if (typeof verifyCredential !== 'function') throw new Error('Verifier is required');
  const sessions = new Map();
  let origin;
  const handler = async (request, response) => {
    let documentRoute = false;
    try {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      } catch {
        return json(response, 404, { error: 'Not found' });
      }
      documentRoute =
        !pathname.startsWith('/api/') &&
        documentPath(pathname) &&
        !pathname.includes('\0') &&
        !pathname.includes('\\');
      if (documentRoute) response.setHeader('Content-Security-Policy', documentCsp);
      if (pathname === '/api/auth/config' && request.method === 'GET')
        return json(response, 200, { clientId });
      if (pathname === '/api/session' && request.method === 'GET') {
        const token = sessionToken(request);
        const session = token && sessions.get(token);
        if (session && session.expiresAt <= now()) sessions.delete(token);
        return json(response, 200, { authenticated: !!session && session.expiresAt > now() });
      }
      if (pathname === '/api/auth/google' && request.method === 'POST') {
        if (request.headers.origin !== origin)
          return json(response, 403, { authenticated: false, error: 'Forbidden' });
        const credential = await bodyCredential(request);
        if (!credential)
          return json(response, 400, { authenticated: false, error: 'Invalid request' });
        let verified;
        try {
          verified = await verifyCredential(credential, clientId);
        } catch {
          /* Provider errors are untrusted. */
        }
        if (!verified || typeof verified.sub !== 'string' || !verified.sub)
          return json(response, 401, { authenticated: false, error: 'Invalid credential' });
        const token = randomBytes(32).toString('base64url');
        sessions.set(token, { sub: verified.sub, expiresAt: now() + sessionLifetimeMs });
        return json(
          response,
          200,
          { authenticated: true },
          { 'set-cookie': cookie(token, secure) },
        );
      }
      if (pathname === '/api/logout' && request.method === 'POST') {
        if (request.headers.origin !== origin)
          return json(response, 403, { authenticated: false, error: 'Forbidden' });
        const token = sessionToken(request);
        if (token) sessions.delete(token);
        return json(
          response,
          200,
          { authenticated: false },
          { 'set-cookie': cookie('', secure, true) },
        );
      }
      if (pathname.startsWith('/api/')) return json(response, 404, { error: 'Not found' });
      if (documentRoute && documentFault) {
        const status = await documentFault({ pathname, request, response });
        if (status !== undefined) return sendDocumentError(request, response, status);
      }
      return staticFile(request, response, pathname);
    } catch {
      if (!response.headersSent) {
        if (documentRoute) sendDocumentError(request, response, 500);
        else json(response, 500, { error: 'Request failed' });
      } else response.end();
    }
  };
  return {
    async listen({ host = '127.0.0.1', port = 3000, tls } = {}) {
      if (!tls && !['127.0.0.1', '::1', 'localhost'].includes(host))
        throw new Error('Plain HTTP is limited to loopback');
      if (secure !== !!tls) throw new Error('Secure cookie mode must match HTTPS');
      const server = tls ? createHttpsServer(tls, handler) : createHttpServer(handler);
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, resolve);
      });
      const address = server.address();
      const hostname = host === '::1' ? '[::1]' : host;
      origin = `${tls ? 'https' : 'http'}://${hostname}:${address.port}`;
      return { server, origin };
    },
  };
}
