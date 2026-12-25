import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../server/app.mjs';
import { writeFile } from 'node:fs/promises';
import https from 'node:https';
import selfsigned from 'selfsigned';

const clientId = 'controlled-client.example.test';
const report = { ticket: 'M4-WP11', testKind: 'isolated HTTP controlled verifier', nodeVersion: process.version, scenarios: [] };

async function request(origin, route, { method = 'GET', body, cookie, requestOrigin, headers = {} } = {}) {
  const response = await fetch(origin + route, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(requestOrigin ? { origin: requestOrigin } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    redirect: 'manual',
  });
  return { status: response.status, body: await response.text(), cookie: response.headers.get('set-cookie'), type: response.headers.get('content-type'), location: response.headers.get('location') };
}

function record(id, observation) { report.scenarios.push({ scenarioId: id, result: 'pass', ...observation }); }
function parsed(response) { return JSON.parse(response.body); }
function sessionCookie(response) { return response.cookie.split(';')[0]; }

test('M4-WP11 same-origin trust and session contract', async () => {
  assert.throws(() => createAppServer({ verifyCredential() {} }), /GOOGLE_WEB_CLIENT_ID/);
  const calls = [];
  let time = 1_700_000_000_000;
  const verifyCredential = async (credential, audience) => {
    calls.push({ case: credential, audience });
    if (credential === 'valid') return { sub: 'verified-sub' };
    if (credential === 'missing-sub') return {};
    throw new Error('controlled rejection');
  };
  const app = createAppServer({ clientId, verifyCredential, now: () => time });
  await assert.rejects(app.listen({ host: '0.0.0.0', port: 0 }), /loopback/);
  const { server, origin } = await app.listen({ port: 0 });
  report.origin = origin;
  try {
    const config = await request(origin, '/api/auth/config');
    assert.equal(config.status, 200);
    assert.deepEqual(parsed(config), { clientId });
    assert.match(config.type, /application\/json/);
    record('config', { status: config.status, shape: '{clientId}' });

    for (const route of ['/beranda', '/login/', '/register/', '/assets/google-icon.svg', '/data/course-catalog.json']) {
      const result = await request(origin, route);
      assert.equal(result.status, 200, route);
      assert.match(result.type, route.endsWith('.svg') ? /image\/svg\+xml/ : route.endsWith('.json') ? /application\/json/ : /text\/html/);
      record(`static:${route}`, { status: result.status, type: result.type });
    }
    for (const route of ['/login', '/register']) {
      const result = await request(origin, route);
      assert.equal(result.status, 301);
      assert.equal(result.location, route + '/');
    }
    for (const route of ['/.git/config', '/server/start.mjs', '/node_modules/google-auth-library/package.json', '/assets/%2e%2e/server/start.mjs']) {
      assert.equal((await request(origin, route)).status, 404, route);
    }
    record('static-boundary', { redirects: 2, deniedPaths: 4 });

    const initial = await request(origin, '/api/session');
    assert.deepEqual(parsed(initial), { authenticated: false });
    assert.deepEqual(parsed(await request(origin, '/api/session', { cookie: 'vb_session=forged' })), { authenticated: false });
    assert.deepEqual(parsed(await request(origin, '/api/session', { cookie: 'videobelajar.demoLoggedIn.v1=true' })), { authenticated: false });
    record('empty-and-forged', { statuses: ['false', 'false', 'false'] });

    for (const requestOrigin of [undefined, 'https://evil.example.test']) {
      const denied = await request(origin, '/api/auth/google', { method: 'POST', body: { credential: 'valid' }, requestOrigin });
      assert.equal(denied.status, 403);
      assert.equal(denied.cookie, null);
      assert.deepEqual(parsed(denied), { authenticated: false, error: 'Forbidden' });
    }
    assert.equal(calls.length, 0);
    record('issue-origin', { missingOrigin: 403, hostileOrigin: 403, verifierCalls: 0 });

    for (const body of ['{bad', {}, { credential: '' }, { credential: 'x'.repeat(8193) }, { credential: 'x'.repeat(17000) }]) {
      const invalid = await request(origin, '/api/auth/google', { method: 'POST', body, requestOrigin: origin });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.cookie, null);
    }
    record('malformed-and-oversized', { cases: 5, status: 400, verifierCalls: 0 });

    for (const credential of ['bad-signature', 'bad-audience', 'bad-issuer', 'expired', 'provider-failure', 'missing-sub']) {
      const denied = await request(origin, '/api/auth/google', { method: 'POST', body: { credential }, requestOrigin: origin });
      assert.equal(denied.status, 401);
      assert.equal(denied.cookie, null);
      assert.deepEqual(parsed(denied), { authenticated: false, error: 'Invalid credential' });
    }
    assert(calls.every(call => call.audience === clientId));
    assert.deepEqual(parsed(await request(origin, '/api/session')), { authenticated: false });
    record('verifier-rejections', { cases: 6, status: 401, noSession: true, audienceBound: true });

    const issued = await request(origin, '/api/auth/google', { method: 'POST', body: { credential: 'valid' }, requestOrigin: origin });
    assert.equal(issued.status, 200);
    assert.deepEqual(parsed(issued), { authenticated: true });
    assert.match(issued.cookie, /^vb_session=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Lax; Path=\/; Max-Age=3600$/);
    const activeCookie = sessionCookie(issued);
    assert(!activeCookie.includes('verified-sub'));
    assert.deepEqual(parsed(await request(origin, '/api/session', { cookie: activeCookie })), { authenticated: true });
    record('verified-issue-reload', { status: 200, cookie: 'opaque; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600; no Secure on loopback HTTP', reloadAuthenticated: true });

    for (const requestOrigin of [undefined, 'https://evil.example.test']) {
      const denied = await request(origin, '/api/logout', { method: 'POST', cookie: activeCookie, requestOrigin });
      assert.equal(denied.status, 403);
      assert.equal(denied.cookie, null);
      assert.deepEqual(parsed(await request(origin, '/api/session', { cookie: activeCookie })), { authenticated: true });
    }
    record('logout-origin', { missingOrigin: 403, hostileOrigin: 403, sessionPreserved: true });

    const logout = await request(origin, '/api/logout', { method: 'POST', cookie: activeCookie, requestOrigin: origin });
    assert.equal(logout.status, 200);
    assert.deepEqual(parsed(logout), { authenticated: false });
    assert.match(logout.cookie, /^vb_session=; HttpOnly; SameSite=Lax; Path=\/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT$/);
    assert.deepEqual(parsed(await request(origin, '/api/session', { cookie: activeCookie })), { authenticated: false });
    const repeat = await request(origin, '/api/logout', { method: 'POST', requestOrigin: origin });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.cookie, logout.cookie);
    record('logout-idempotent', { status: 200, revoked: true, repeatedWithoutSession: 200, expiredCookie: true });

    const second = await request(origin, '/api/auth/google', { method: 'POST', body: { credential: 'valid' }, requestOrigin: origin });
    const expiringCookie = sessionCookie(second);
    time += 60 * 60 * 1000;
    assert.deepEqual(parsed(await request(origin, '/api/session', { cookie: expiringCookie })), { authenticated: false });
    record('absolute-expiry', { lifetimeMinutes: 60, expiredAuthenticated: false });

    const third = await request(origin, '/api/auth/google', { method: 'POST', body: { credential: 'valid' }, requestOrigin: origin });
    const orphanCookie = sessionCookie(third);
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    const fresh = await createAppServer({ clientId, verifyCredential }).listen({ port: 0 });
    try {
      assert.deepEqual(parsed(await request(fresh.origin, '/api/session', { cookie: orphanCookie })), { authenticated: false });
    } finally {
      await new Promise(resolve => fresh.server.close(resolve));
    }
    record('restart-orphan', { authenticated: false });
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
  }

  {
    const generated = selfsigned.generate([{ name: 'commonName', value: 'localhost' }], { keySize: 2048, days: 1, algorithm: 'sha256' });
    const tls = { key: generated.private, cert: generated.cert };
    const secureApp = await createAppServer({ clientId, verifyCredential, secure: true }).listen({ port: 0, tls });
    try {
      const httpsResult = await new Promise((resolve, reject) => {
        const req = https.request(secureApp.origin + '/api/auth/google', { method: 'POST', rejectUnauthorized: false, headers: { origin: secureApp.origin, 'content-type': 'application/json' } }, response => {
          response.resume();
          response.on('end', () => resolve({ status: response.statusCode, cookie: response.headers['set-cookie']?.[0] }));
        });
        req.on('error', reject);
        req.end(JSON.stringify({ credential: 'valid' }));
      });
      assert.equal(httpsResult.status, 200);
      assert.match(httpsResult.cookie, /; Secure$/);
      record('https-cookie', { status: 200, secureAttribute: true });
    } finally {
      await new Promise(resolve => secureApp.server.close(resolve));
    }
  }
  if (process.env.M4_REPORT_PATH) await writeFile(process.env.M4_REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
});
