const { test, expect } = require('@playwright/test');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const origin = process.env.M4_WP13_ORIGIN || 'http://127.0.0.1:3000';
const output = path.resolve(process.env.M4_WP13_LIVE_OUTPUT || 'test-results/m4-wp13-live');

function safeUrl(value) {
  const url = new URL(value);
  return `${url.origin}${url.pathname}`;
}

test('WP-13 real Google account flow recorder', async ({ browser }) => {
  test.setTimeout(12 * 60 * 1000);
  mkdirSync(output, { recursive: true });

  const report = {
    ticket: 'M4-WP13',
    testKind: 'real-google; human-operated chooser; no screenshots or credential data',
    codeCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    origin,
    nodeVersion: process.version,
    playwrightVersion: require('@playwright/test/package.json').version,
    browserVersion: browser.version(),
    googleLibrary: 'https://accounts.google.com/gsi/client',
    scenarios: [],
  };

  async function observeRoute(entryRoute, viewport) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const scenario = {
      entryRoute,
      viewport,
      events: [],
      resources: [],
      outcome: 'blocked',
    };
    const seenResources = new Set();
    const addResource = (resource) => {
      const key = `${resource.kind}|${resource.url}|${resource.status || ''}`;
      if (seenResources.has(key)) return;
      seenResources.add(key);
      scenario.resources.push(resource);
    };

    context.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin.includes('google') || url.origin === new URL(origin).origin) {
        addResource({
          kind: request.resourceType(),
          method: request.method(),
          url: safeUrl(request.url()),
        });
      }
      if (url.origin === new URL(origin).origin && url.pathname.startsWith('/api/')) {
        scenario.events.push({
          event: 'request',
          method: request.method(),
          path: url.pathname,
        });
      }
    });

    context.on('response', async (response) => {
      const request = response.request();
      const url = new URL(response.url());
      const headers = response.headers();
      const resource = {
        kind: request.resourceType(),
        method: request.method(),
        url: safeUrl(response.url()),
        status: response.status(),
      };
      if (headers['cross-origin-opener-policy'])
        resource.coop = headers['cross-origin-opener-policy'];
      if (headers['cross-origin-embedder-policy'])
        resource.coep = headers['cross-origin-embedder-policy'];
      if (url.origin.includes('google') || url.origin === new URL(origin).origin)
        addResource(resource);
      if (url.origin === new URL(origin).origin && url.pathname.startsWith('/api/')) {
        scenario.events.push({
          event: 'response',
          method: request.method(),
          path: url.pathname,
          status: response.status(),
        });
      }
    });

    try {
      await page.goto(`${origin}${entryRoute}`);
      await expect(page.locator('#google-control iframe')).toBeAttached();
      console.log(
        `WP-13 ${entryRoute} ready (${viewport.width}x${viewport.height}). Use the visible Google button and complete the chooser manually. No account screenshots will be taken.`,
      );

      const authResponse = page.waitForResponse(
        (response) =>
          new URL(response.url()).origin === new URL(origin).origin &&
          new URL(response.url()).pathname === '/api/auth/google' &&
          response.request().method() === 'POST',
        { timeout: 5 * 60 * 1000 },
      );
      const response = await authResponse;
      const authBody = await response.json();
      scenario.events.push({
        event: 'verified-auth-result',
        method: 'POST',
        path: '/api/auth/google',
        status: response.status(),
        authenticated: authBody.authenticated === true,
      });
      await expect(page).toHaveURL(`${origin}/`);
      await expect(page.locator('#demo-avatar')).toBeVisible();
      const initialSession = await (await page.request.get(`${origin}/api/session`)).json();
      scenario.events.push({
        event: 'session-after-provider',
        method: 'GET',
        path: '/api/session',
        authenticated: initialSession.authenticated === true,
      });

      await page.reload();
      await expect(page.locator('#demo-avatar')).toBeVisible();
      const reloadSession = await (await page.request.get(`${origin}/api/session`)).json();
      scenario.events.push({
        event: 'session-after-reload',
        method: 'GET',
        path: '/api/session',
        authenticated: reloadSession.authenticated === true,
        uiState: 'logged-in',
      });

      await page.locator('#demo-avatar').click();
      await expect(page.locator('#logout-button')).toBeVisible();
      const logoutResponse = page.waitForResponse(
        (item) =>
          new URL(item.url()).origin === new URL(origin).origin &&
          new URL(item.url()).pathname === '/api/logout' &&
          item.request().method() === 'POST',
      );
      await page.locator('#logout-button').click();
      const logout = await logoutResponse;
      await expect(page.locator('#demo-avatar')).toBeHidden();
      const finalSession = await (await page.request.get(`${origin}/api/session`)).json();
      scenario.events.push({
        event: 'logout-and-final-session',
        method: 'POST /api/logout; GET /api/session',
        status: logout.status(),
        authenticated: finalSession.authenticated === true,
        uiState: 'public',
      });
      scenario.outcome =
        response.status() === 200 &&
        initialSession.authenticated === true &&
        reloadSession.authenticated === true &&
        logout.status() === 200 &&
        finalSession.authenticated === false
          ? 'pass'
          : 'fail';
    } catch {
      scenario.outcome = 'blocked';
      scenario.note = 'The real-provider flow did not reach all recorded checkpoints.';
    } finally {
      report.scenarios.push(scenario);
      await context.close();
    }
  }

  try {
    await observeRoute('/login/', { width: 1440, height: 900 });
    await observeRoute('/register/', { width: 390, height: 844 });
  } finally {
    writeFileSync(
      path.join(output, 'real-google-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
    );
  }

  expect(report.scenarios.map((scenario) => scenario.outcome)).toEqual(['pass', 'pass']);
});
