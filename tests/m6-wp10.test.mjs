import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createAppServer } from '../server/app.mjs';
import { documentCsp } from '../server/csp.mjs';

test('the local server enforces CSP on document responses without changing other response types', async () => {
  const output = path.resolve(process.env.M6_WP10_HTTP_OUTPUT || 'test-results/m6-wp10-http');
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
    documentFault: ({ pathname }) => {
      if (pathname === '/controlled-500') throw new Error('private detail');
      if (pathname === '/controlled-502') return 502;
    },
  }).listen({ port: 0 });
  const matrix = [];
  const request = async (route, method = 'GET') => {
    const response = await fetch(origin + route, { method, redirect: 'manual' });
    const result = {
      status: response.status,
      location: response.headers.get('location'),
      type: response.headers.get('content-type'),
      csp: response.headers.get('content-security-policy'),
      reportOnly: response.headers.get('content-security-policy-report-only'),
      body: await response.text(),
    };
    matrix.push({
      codeCommit,
      headerSource: 'server',
      origin,
      route,
      method,
      status: result.status,
      location: result.location,
      contentType: result.type,
      policy: result.csp,
      reportOnly: result.reportOnly,
      bodyBytes: Buffer.byteLength(result.body),
      sharedHeader: result.body.includes('class="site-header"'),
    });
    return result;
  };
  try {
    for (const [route, status] of [
      ['/beranda', 200],
      ['/login/', 200],
      ['/register/', 200],
      ['/missing-page', 404],
      ['/index.html', 404],
      ['/controlled-500', 500],
      ['/controlled-502', 502],
    ]) {
      const get = await request(route);
      const head = await request(route, 'HEAD');
      for (const result of [get, head]) {
        assert.equal(result.status, status, route);
        assert.equal(result.csp, documentCsp, route);
        assert.equal(result.reportOnly, null, route);
        assert.match(result.type, /^text\/html; charset=utf-8/, route);
      }
      assert.match(get.body, /class="site-header"/, route);
      assert.equal(head.body, '', route);
    }
    for (const route of ['/', '/beranda/']) {
      const result = await request(route);
      assert.equal(result.status, 302);
      assert.equal(result.location, '/beranda');
      assert.equal(result.body, '');
      assert.equal(result.csp, documentCsp);
    }
    for (const [route, status, type] of [
      ['/api/session', 200, 'application/json'],
      ['/api/missing', 404, 'application/json'],
      ['/assets/videobelajar-logo.svg', 200, 'image/svg+xml'],
      ['/assets/missing.png', 404, 'application/json'],
      ['/data/course-catalog.json', 200, 'application/json'],
    ]) {
      const result = await request(route);
      assert.equal(result.status, status, route);
      assert.ok(result.type.startsWith(type), route);
      assert.equal(result.csp, null, route);
    }
  } finally {
    mkdirSync(output, { recursive: true });
    writeFileSync(path.join(output, 'matrix.json'), `${JSON.stringify(matrix, null, 2)}\n`);
    await new Promise((resolve) => server.close(resolve));
  }
});
