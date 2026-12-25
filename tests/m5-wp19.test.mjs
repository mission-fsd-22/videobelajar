import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createAppServer } from '../server/app.mjs';
import { responseText, textForStatus } from '../server/document-view.mjs';

const expected = JSON.parse(await readFile(new URL('./m5-wp19-map.json', import.meta.url)));

test('the complete accepted response map and class fallbacks', () => {
  assert.equal(responseText.size, Object.keys(expected).length);
  for (const [code, text] of Object.entries(expected)) {
    assert.deepEqual(textForStatus(Number(code)), text, code);
  }
  for (const code of [418, 499])
    assert.deepEqual(textForStatus(code), [
      'Permintaan tidak dapat diproses',
      'Maaf, halaman ini tidak dapat dibuka. Periksa kembali lalu coba lagi.',
    ]);
  for (const code of [510, 599]) assert.deepEqual(textForStatus(code), expected['500']);
  for (const code of [100, 200, 302, 399, 600, 404.5])
    assert.throws(() => textForStatus(code), RangeError);
});

test('production handler keeps document, API, asset and started-response boundaries', async () => {
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
    documentFault: ({ pathname, response }) => {
      if (pathname === '/controlled-500') throw new Error('private fault detail');
      if (pathname === '/controlled-502') return 502;
      if (pathname === '/post-start') {
        response.writeHead(503, { 'content-type': 'text/plain' });
        throw new Error('private fault detail');
      }
    },
  }).listen({ port: 0 });
  const raw = async (route, method = 'GET') => {
    const response = await fetch(origin + route, { method, redirect: 'manual' });
    return {
      status: response.status,
      type: response.headers.get('content-type'),
      body: await response.text(),
      headers: response.headers,
    };
  };
  try {
    for (const [route, status] of [
      ['/missing-page', 404],
      ['/controlled-500', 500],
      ['/controlled-502', 502],
      ['/index.html', 404],
    ]) {
      const get = await raw(route);
      const head = await raw(route, 'HEAD');
      assert.equal(get.status, status);
      assert.equal(head.status, status);
      assert.match(get.type, /^text\/html; charset=utf-8/);
      assert.equal(head.type, get.type);
      assert.equal(head.headers.get('content-length'), get.headers.get('content-length'));
      assert.equal(head.body, '');
      assert.match(get.body, new RegExp(`<p class="error-code">${status}</p>`));
      assert.ok(get.body.includes(textForStatus(status)[0]));
      assert.ok(get.body.includes(textForStatus(status)[1]));
      assert.match(get.body, /href="\/beranda">Kembali ke Beranda/);
      assert.match(get.body, /class="site-header"/);
      assert.doesNotMatch(get.body, /private fault detail|server\/app\.mjs|vb_session=/);
    }
    for (const route of [
      '/api/nope',
      '/assets/missing.png',
      '/assets/missing',
      '/main.js',
      '/server/app.mjs',
      '/%00',
      '/%zz',
      '/%5cserver%5capp.mjs',
      '/assets/%2e%2e/server/app.mjs',
    ]) {
      const result = await raw(route);
      assert.equal(result.status, 404, route);
      assert.doesNotMatch(result.type, /text\/html/, route);
      assert.doesNotMatch(result.body, /class="error-code"/, route);
    }
    assert.equal((await raw('/api/auth/config')).status, 200);
    assert.equal((await raw('/assets/videobelajar-logo.svg')).status, 200);
    assert.equal((await raw('/beranda')).status, 200);
    assert.equal((await raw('/')).status, 302);
    assert.equal((await raw('/beranda/')).status, 302);
    const started = await raw('/post-start');
    assert.equal(started.status, 503);
    assert.equal(started.type, 'text/plain');
    assert.equal(started.body, '');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
