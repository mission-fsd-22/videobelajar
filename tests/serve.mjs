import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};
const publicFiles = new Set([
  '/beranda',
  '/beranda/beranda.js',
  '/beranda/beranda.css',
  '/styles.css',
  '/demo-state.js',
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

export function startServer() {
  const port = Number(process.env.M3_PORT ?? 4173);
  const server = createServer(async (request, response) => {
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') throw new Error('method');
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (pathname.includes('\0') || pathname.includes('\\')) throw new Error('path');
      if (pathname === '/' || pathname === '/beranda/') {
        response.writeHead(302, { location: '/beranda' });
        response.end();
        return;
      }
      if (!publicFiles.has(pathname) && !/^\/assets\/[A-Za-z0-9._-]+$/.test(pathname))
        throw new Error('not public');
      const target = path.resolve(root, pathname === '/beranda' ? 'beranda/index.html' : `.${pathname}`);
      if (!target.startsWith(root + path.sep)) throw new Error('outside root');
      const entry = await stat(target);
      if (entry.isDirectory() && !pathname.endsWith('/')) {
        response.writeHead(301, { location: pathname + '/' });
        response.end();
        return;
      }
      const file = entry.isDirectory() ? path.join(target, 'index.html') : target;
      if (!(await realpath(file)).startsWith(root + path.sep)) throw new Error('outside root');
      response.writeHead(200, {
        'content-type': `${types[path.extname(file)] || 'application/octet-stream'}${['.html', '.js', '.json', '.css'].includes(path.extname(file)) ? '; charset=utf-8' : ''}`,
      });
      response.end(request.method === 'HEAD' ? undefined : await readFile(file));
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end(request.method === 'HEAD' ? undefined : 'Not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().then((server) =>
    console.log(`M3 server http://127.0.0.1:${server.address().port}`),
  );
}
