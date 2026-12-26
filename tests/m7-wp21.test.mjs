import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createAppServer } from '../server/app.mjs';
import { documentCsp } from '../server/csp.mjs';

const output = process.env.M7_WP21_OUTPUT || 'test-results/m7-wp21';
const observations = [];
const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const markerKey = 'videobelajar.demoLoggedIn.v1';
const accountKey = 'videobelajar.demoAccount.v1';
mkdirSync(output, { recursive: true });
const { server, origin } = await createAppServer({
  clientId: 'controlled-client.example.test',
  verifyCredential: async (value) => {
    if (value !== 'valid') throw new Error('invalid credential');
    return { sub: 'controlled-subject' };
  },
  documentFault: ({ pathname }) => (pathname === '/server-error' ? 500 : undefined),
}).listen({ port: 0 });
const browser = await chromium.launch();

async function scenario(id, route, { marker = false, session = false, intercept } = {}) {
  const context = await browser.newContext();
  const violations = [];
  await context.exposeBinding('recordPolicyViolation', (_, value) => violations.push(value));
  await context.addInitScript(
    ({ markerKey, accountKey, marker }) => {
      globalThis.sessionFetchOptions = [];
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (...args) => {
        if (args[0] === '/api/session') globalThis.sessionFetchOptions.push(args[1]?.cache);
        return originalFetch(...args);
      };
      globalThis.document.addEventListener('securitypolicyviolation', (event) => {
        globalThis.recordPolicyViolation({
          directive: event.effectiveDirective,
          blocked: event.blockedURI,
        });
      });
      globalThis.google = {
        accounts: {
          id: {
            initialize(config) {
              globalThis.googleCallback = config.callback;
            },
            renderButton(element) {
              element.textContent = 'Google';
            },
          },
        },
      };
      if (marker && !sessionStorage.getItem('test-seeded')) {
        localStorage.setItem(
          accountKey,
          JSON.stringify({
            version: 1,
            name: 'Demo',
            email: 'demo@example.test',
            gender: 'Wanita',
            phone: '81234567890',
            password: 'demo-password',
          }),
        );
        localStorage.setItem(markerKey, JSON.stringify({ version: 1, email: 'demo@example.test' }));
        sessionStorage.setItem('test-seeded', '1');
      }
    },
    { markerKey, accountKey, marker },
  );
  if (session) {
    const issued = await context.request.post(origin + '/api/auth/google', {
      headers: { origin },
      data: { credential: 'valid' },
    });
    assert.equal(issued.status(), 200);
  }
  if (intercept) await context.route('**/api/session', intercept);
  const page = await context.newPage();
  const requests = [];
  const apiEvents = [];
  const cspConsole = [];
  page.on('console', (message) => {
    if (/Content-Security-Policy|violat(?:es|ion)/i.test(message.text()))
      cspConsole.push(message.text());
  });
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith('/api/')) apiEvents.push({ method: request.method(), pathname });
    if (pathname === '/api/session') requests.push({ method: request.method() });
  });
  const response = await page.goto(origin + route);
  assert.equal(
    response.status(),
    route === '/missing-page' ? 404 : route === '/server-error' ? 500 : 200,
  );
  assert.equal(response.headers()['content-security-policy'], documentCsp);
  const module = await context.request.get(origin + '/session.js');
  assert.equal(module.status(), 200);
  assert.match(module.headers()['content-type'], /text\/javascript/);
  return {
    context,
    page,
    requests,
    apiEvents,
    cspConsole,
    violations,
    policy: response.headers()['content-security-policy'],
  };
}

async function close(item, id, details) {
  assert.deepEqual(item.violations, [], `${id}: CSP violations`);
  assert.deepEqual(item.cspConsole, [], `${id}: CSP console`);
  const fetchOptions = await item.page.evaluate(() => globalThis.sessionFetchOptions);
  assert(fetchOptions.length > 0, `${id}: session fetch`);
  assert(
    fetchOptions.every((cache) => cache === 'no-store'),
    `${id}: no-store`,
  );
  observations.push({
    id,
    ...details,
    requests: item.requests,
    apiEvents: item.apiEvents,
    cspConsole: item.cspConsole,
    fetchOptions,
    cspViolations: item.violations,
  });
  await item.context.close();
}

try {
  const initial = await scenario('initial', '/beranda');
  await initial.page.locator('#session-feedback').waitFor({ state: 'hidden' });
  assert.equal(await initial.page.locator('#demo-avatar').isVisible(), false);
  assert.equal(await initial.page.locator('.public-links').isVisible(), true);
  assert.deepEqual(
    await initial.page.evaluate(async () => (await import('/session.js')).readSession()),
    false,
  );
  assert.deepEqual(await (await initial.context.request.get(origin + '/api/session')).json(), {
    authenticated: false,
  });
  await close(initial, 'initial-public', { public: true, readerReturn: false });

  const demo = await scenario('demo', '/beranda', { marker: true });
  await demo.page.locator('#demo-avatar').waitFor({ state: 'visible' });
  assert.equal(
    await demo.page.locator('#demo-avatar').getAttribute('aria-label'),
    'Buka menu akun demo',
  );
  await close(demo, 'demo', { avatar: 'demo' });

  const google = await scenario('google', '/beranda', { marker: true, session: true });
  await google.page.locator('#demo-avatar').waitFor({ state: 'visible' });
  assert.deepEqual(
    await google.page.evaluate(async () => (await import('/session.js')).readSession()),
    true,
  );
  assert.equal(
    await google.page.locator('#demo-avatar').getAttribute('aria-label'),
    'Buka menu akun Google',
  );
  await google.page.reload();
  assert.equal(
    await google.page.locator('#demo-avatar').getAttribute('aria-label'),
    'Buka menu akun Google',
  );
  await google.page.locator('#demo-avatar').click();
  await google.page.locator('#logout-button').click();
  await google.page.waitForFunction((key) => localStorage.getItem(key) === null, markerKey);
  await google.page.locator('.public-links').waitFor({ state: 'visible' });
  assert.deepEqual(await (await google.context.request.get(origin + '/api/session')).json(), {
    authenticated: false,
  });
  assert(google.requests.length >= 3);
  const logoutIndex = google.apiEvents.findIndex((event) => event.pathname === '/api/logout');
  assert(logoutIndex >= 0);
  assert(
    google.apiEvents.slice(logoutIndex + 1).some((event) => event.pathname === '/api/session'),
  );
  await close(google, 'google-precedence-reload-logout', {
    avatar: 'google',
    postLogout: false,
    demoCleared: true,
  });

  for (const route of ['/login/', '/register/']) {
    const account = await scenario(`account-${route}`, route);
    await account.page.locator('#google-control').getByText('Google').waitFor();
    assert.equal(await account.page.locator('form button[type=submit]').isDisabled(), false);
    await close(account, `account-ready-${route}`, { formReady: true });

    const guarded = await scenario(`guard-${route}`, route, { marker: true });
    await guarded.page.locator('#signed-in-route').waitFor({ state: 'visible' });
    assert.equal(await guarded.page.locator('form').isVisible(), false);
    await close(guarded, `account-guard-${route}`, { blocked: true });
  }

  const failedCredential = await scenario('failed-credential', '/login/');
  await failedCredential.page.locator('#google-control').getByText('Google').waitFor();
  await failedCredential.page.evaluate(() => globalThis.googleCallback({ credential: 'invalid' }));
  await failedCredential.page.locator('#auth-retry').waitFor({ state: 'visible' });
  assert.equal(
    await failedCredential.page.locator('#auth-feedback').textContent(),
    'Masuk dengan Google gagal. Coba lagi.',
  );
  await close(failedCredential, 'failed-credential', { retry: true });

  const verifiedCredential = await scenario('verified-credential', '/login/');
  await verifiedCredential.page.locator('#google-control').getByText('Google').waitFor();
  await verifiedCredential.page.evaluate(() => globalThis.googleCallback({ credential: 'valid' }));
  await verifiedCredential.page.waitForURL('**/beranda');
  await verifiedCredential.page.locator('#demo-avatar').waitFor({ state: 'visible' });
  assert.deepEqual(
    await (await verifiedCredential.context.request.get(origin + '/api/session')).json(),
    { authenticated: true },
  );
  const credentialPost = verifiedCredential.apiEvents.findIndex(
    (event) => event.pathname === '/api/auth/google',
  );
  assert(credentialPost >= 0);
  assert(
    verifiedCredential.apiEvents
      .slice(credentialPost + 1)
      .some((event) => event.pathname === '/api/session'),
  );
  await close(verifiedCredential, 'verified-credential', { navigated: true, session: true });

  const failureCases = [
    ['status', (route) => route.fulfill({ status: 503, body: '{}' })],
    ['json', (route) => route.fulfill({ status: 200, body: '{' })],
    [
      'shape',
      (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"authenticated":"true"}',
        }),
    ],
    [
      'null-shape',
      (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }),
    ],
    ['network', (route) => route.abort()],
  ];
  for (const [id, intercept] of failureCases) {
    const item = await scenario(id, '/login/', { intercept });
    await item.page.locator('#auth-retry').waitFor({ state: 'visible' });
    assert.equal(
      await item.page.locator('#auth-feedback').textContent(),
      'Status atau Google belum tersedia. Coba lagi.',
    );
    const error = await item.page.evaluate(async () => {
      try {
        await (await import('/session.js')).readSession();
        return null;
      } catch (caught) {
        return { name: caught.name, message: caught.message };
      }
    });
    if (id === 'status' || id === 'shape' || id === 'null-shape') {
      assert.deepEqual(error, { name: 'Error', message: 'session' });
    } else assert(error?.message);
    if (id === 'status') {
      await item.context.unroute('**/api/session');
      await item.page.locator('#auth-retry').click();
      await item.page.locator('#google-control').getByText('Google').waitFor();
    }
    await close(item, `account-${id}`, { retry: true, readerError: error });

    const header = await scenario(`header-${id}`, '/beranda', { intercept });
    await header.page
      .getByText('Status sesi tidak tersedia. Muat ulang halaman untuk mencoba lagi.')
      .waitFor();
    assert.equal(await header.page.locator('#demo-avatar').isVisible(), false);
    await close(header, `header-${id}`, { errorState: true });
  }

  const docs = await scenario('error-document', '/missing-page');
  await docs.page.locator('#session-feedback').waitFor({ state: 'hidden' });
  await close(docs, '404-document', { moduleLoaded: true });

  const serverError = await scenario('server-error-document', '/server-error');
  await serverError.page.locator('#session-feedback').waitFor({ state: 'hidden' });
  await close(serverError, '500-document', { moduleLoaded: true });

  assert(observations.every((item) => item.requests.every((request) => request.method === 'GET')));
  writeFileSync(
    `${output}/observations.json`,
    JSON.stringify({ codeCommit, origin, browser: browser.version(), observations }, null, 2),
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
