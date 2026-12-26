const { test, expect } = require('@playwright/test');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const accountKey = 'videobelajar.demoAccount.v1';
const markerKey = 'videobelajar.demoLoggedIn.v1';
const demo = {
  version: 1,
  name: 'Demo',
  email: 'demo@example.test',
  gender: 'Wanita',
  phone: '81234567890',
  password: 'sample-password',
};

test('WP-12 browser session paths', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async (credential) =>
      credential === 'accepted-credential' ? { sub: 'controlled-subject' } : null,
  }).listen({ port: 0 });
  const results = [];
  const output = path.resolve(process.env.M4_WP12_OUTPUT || 'test-results/m4-wp12');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const captures = [];
  const shot = async (page, name) => {
    const file = `${name}.png`;
    await page.screenshot({ path: path.join(output, file), fullPage: true });
    const sessionAuthenticated = (await (await page.request.get(origin + '/api/session')).json())
      .authenticated;
    const demoMarkerPresent = await page.evaluate((key) => !!localStorage.getItem(key), markerKey);
    captures.push({
      name,
      file,
      route: new URL(page.url()).pathname,
      viewport: page.viewportSize(),
      source: sessionAuthenticated ? 'google' : demoMarkerPresent ? 'demo' : 'public',
      sessionAuthenticated,
      demoMarkerPresent,
      uiState: await page.evaluate(
        () =>
          document.querySelector('#demo-avatar')?.getAttribute('aria-label') ||
          document.querySelector('#signed-in-route')?.textContent ||
          'public',
      ),
      codeCommit,
    });
  };
  const use = async (name, viewport, body) => {
    const context = await browser.newContext({ viewport });
    const requests = [];
    context.on('response', (response) => {
      if (response.url().startsWith(origin + '/api/'))
        requests.push({
          path: new URL(response.url()).pathname,
          method: response.request().method(),
          status: response.status(),
        });
    });
    await context.route('https://accounts.google.com/gsi/client', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `window.google={accounts:{id:{initialize(config){window.__gisCallback=config.callback},renderButton(node,options){const button=document.createElement('button');button.type='button';button.textContent='Google';button.style.width=options.width+'px';node.append(button)}}}};`,
      }),
    );
    const page = await context.newPage();
    try {
      await body(page, context, shot);
      results.push({
        scenarioId: name,
        viewport,
        route: new URL(page.url()).pathname,
        sessionAuthenticated: (await (await page.request.get(origin + '/api/session')).json())
          .authenticated,
        demoMarkerPresent: await page.evaluate((key) => !!localStorage.getItem(key), markerKey),
        uiState:
          (await page.locator('#demo-avatar').count()) &&
          (await page.locator('#demo-avatar').isVisible())
            ? 'logged-in'
            : 'public',
        requests,
        outcome: 'pass',
      });
    } finally {
      await context.close();
    }
  };
  const desktop = { width: 1440, height: 900 };
  const mobile = { width: 390, height: 844 };
  try {
    for (const [route, viewport] of [
      ['/login/', desktop],
      ['/register/', mobile],
    ]) {
      await use(`google-${route}`, viewport, async (page, context, capture) => {
        await page.goto(origin + route);
        await expect(page.locator('#google-control button')).toBeVisible();
        await capture(
          page,
          `${route === '/login/' ? 'login' : 'register'}-google-${viewport.width}`,
        );
        const otherViewport = viewport.width === desktop.width ? mobile : desktop;
        const button = page.locator('#google-control button');
        await button.focus();
        for (const size of [otherViewport, viewport]) {
          await page.setViewportSize(size);
          await expect
            .poll(() =>
              page.evaluate(() => {
                const control = document.querySelector('#google-control');
                const rendered = control.querySelector('button');
                return (
                  Math.round(rendered.getBoundingClientRect().width) ===
                    Math.min(control.clientWidth, 400) &&
                  document.documentElement.scrollWidth <= document.documentElement.clientWidth
                );
              }),
            )
            .toBe(true);
          await expect(button).toBeFocused();
        }
        await page.evaluate(() => window.__gisCallback({ credential: 'accepted-credential' }));
        await expect(page).toHaveURL(origin + '/beranda');
        await expect(page.locator('#demo-avatar')).toBeVisible();
        await capture(page, `google-header-${viewport.width}`);
        await expect(page.locator('#demo-avatar')).toHaveAttribute(
          'aria-label',
          'Buka menu akun Google',
        );
        await page.goto(origin + route);
        await expect(page.locator('#signed-in-route')).toBeVisible();
        await expect(page.locator('#login-form, #register-form')).toBeHidden();
        await page.locator('.signed-in-link').click();
        await expect(page.locator('#demo-avatar')).toBeVisible();
        await page.locator('#demo-avatar').focus();
        await expect(page.locator('#demo-avatar')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('#logout-button')).toBeVisible();
        await page.keyboard.press('Tab');
        await expect(page.locator('#logout-button')).toBeFocused();
        await capture(page, `account-dropdown-${viewport.width}`);
        await page.keyboard.press('Escape');
        await expect(page.locator('#logout-button')).toBeHidden();
        await expect(page.locator('#demo-avatar')).toBeFocused();
        await page.locator('#demo-avatar').click();
        await page.locator('#logout-button').click();
        await expect(page.locator('#demo-avatar')).toBeHidden();
        if (viewport.width < 768) await page.locator('.menu-toggle').click();
        await expect(page.locator('.login-link')).toBeVisible();
        await page.reload();
        await expect(page.locator('#demo-avatar')).toBeHidden();
      });
    }
    await use('rejected-and-cancelled', desktop, async (page) => {
      await page.goto(origin + '/login/');
      await expect(page.locator('#google-control button')).toBeVisible();
      await page.evaluate(() => window.__gisCallback({}));
      await expect(page.locator('#auth-feedback')).toContainText('dibatalkan');
      await page.evaluate(() => window.__gisCallback({ credential: 'invalid' }));
      await expect(page.locator('#auth-feedback')).toContainText('gagal');
      await expect(page).toHaveURL(origin + '/login/');
      await expect
        .poll(async () => (await page.request.get(origin + '/api/session')).json())
        .toEqual({ authenticated: false });
    });
    await use('invalid-config-retry', desktop, async (page, context) => {
      await context.route('**/api/auth/config', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '{"clientId":""}' }),
      );
      await page.goto(origin + '/login/');
      await expect(page.locator('#auth-feedback')).toContainText('belum tersedia');
      await expect(page.locator('#google-control')).toBeEmpty();
      await context.unroute('**/api/auth/config');
      await page.locator('#auth-retry').click();
      await expect(page.locator('#google-control button')).toBeVisible();
    });
    await use('gis-script-failure-retry', mobile, async (page, context) => {
      await context.unroute('https://accounts.google.com/gsi/client');
      await context.route('https://accounts.google.com/gsi/client', (route) => route.abort());
      await page.goto(origin + '/login/');
      await expect(page.locator('#auth-feedback')).toContainText('Google belum dapat dimuat');
      await expect(page.locator('#auth-retry')).toBeVisible();
      await context.unroute('https://accounts.google.com/gsi/client');
      await context.route('https://accounts.google.com/gsi/client', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: `window.google={accounts:{id:{initialize(config){window.__gisCallback=config.callback},renderButton(node){const button=document.createElement('button');button.type='button';button.textContent='Google';node.append(button)}}}};`,
        }),
      );
      await page.locator('#auth-retry').click();
      await expect(page.locator('#google-control button')).toBeVisible();
    });
    await use('request-failure-retry', mobile, async (page, context) => {
      await page.goto(origin + '/register/');
      await expect(page.locator('#google-control button')).toBeVisible();
      await context.route('**/api/auth/google', (route) => route.abort());
      await page.evaluate(() => window.__gisCallback({ credential: 'accepted-credential' }));
      await expect(page.locator('#auth-feedback')).toContainText('gagal');
      await expect(page).toHaveURL(origin + '/register/');
      await context.unroute('**/api/auth/google');
      await page.locator('#auth-retry').click();
      await expect(page.locator('#google-control button')).toBeVisible();
      await page.evaluate(() => window.__gisCallback({ credential: 'accepted-credential' }));
      await expect(page).toHaveURL(origin + '/beranda');
      await expect(page.locator('#demo-avatar')).toBeVisible();
    });
    await use('session-status-failure', desktop, async (page, context) => {
      await context.route('**/api/session', (route) => route.fulfill({ status: 503, body: '{}' }));
      await page.goto(origin + '/beranda');
      await expect(page.locator('#session-feedback')).toContainText('tidak tersedia');
      await expect(page.locator('#demo-avatar')).toBeHidden();
      await expect(page.locator('.login-link')).toBeHidden();
      await context.unroute('**/api/session');
      await page.reload();
      await expect(page.locator('.login-link')).toBeVisible();
    });
    await use('demo-guard-and-logout', mobile, async (page) => {
      await page.goto(origin + '/beranda');
      await page.evaluate(
        ([ak, mk, record]) => {
          localStorage.setItem(ak, JSON.stringify(record));
          localStorage.setItem(mk, JSON.stringify({ version: 1, email: record.email }));
        },
        [accountKey, markerKey, demo],
      );
      await page.reload();
      await expect(page.locator('#demo-avatar')).toBeVisible();
      await page.goto(origin + '/register/');
      await expect(page.locator('#signed-in-route')).toBeVisible();
      await shot(page, 'demo-route-guard-mobile');
      await page.locator('.signed-in-link').click();
      await page.locator('#demo-avatar').click();
      await page.locator('#logout-button').click();
      await expect(page.locator('.menu-toggle')).toBeVisible();
      expect(await page.evaluate((key) => localStorage.getItem(key), markerKey)).toBeNull();
      expect(await page.evaluate((key) => localStorage.getItem(key), accountKey)).not.toBeNull();
    });
    await use('logout-failure', desktop, async (page, context) => {
      await page.goto(origin + '/beranda');
      await page.evaluate(
        ([ak, mk, record]) => {
          localStorage.setItem(ak, JSON.stringify(record));
          localStorage.setItem(mk, JSON.stringify({ version: 1, email: record.email }));
        },
        [accountKey, markerKey, demo],
      );
      await page.reload();
      await context.route('**/api/logout', (route) => route.fulfill({ status: 503, body: '{}' }));
      await page.locator('#demo-avatar').click();
      await page.locator('#logout-button').click();
      await expect(page.locator('#session-feedback')).toContainText('gagal');
      await shot(page, 'logout-failure-desktop');
      expect(await page.evaluate((key) => localStorage.getItem(key), markerKey)).not.toBeNull();
      await context.unroute('**/api/logout');
      await page.locator('#logout-button').click();
      await expect(page.locator('.login-link')).toBeVisible();
    });
    await use('overlap-google-priority', desktop, async (page) => {
      await page.goto(origin + '/login/');
      await expect(page.locator('#google-control button')).toBeVisible();
      await page.evaluate(() => window.__gisCallback({ credential: 'accepted-credential' }));
      await expect(page).toHaveURL(origin + '/beranda');
      await page.evaluate(
        ([ak, mk, record]) => {
          localStorage.setItem(ak, JSON.stringify(record));
          localStorage.setItem(mk, JSON.stringify({ version: 1, email: record.email }));
        },
        [accountKey, markerKey, demo],
      );
      await page.reload();
      await expect(page.locator('#demo-avatar')).toHaveAttribute(
        'aria-label',
        'Buka menu akun Google',
      );
      await page.locator('#demo-avatar').click();
      await page.locator('#logout-button').click();
      await expect(page.locator('.login-link')).toBeVisible();
      expect(await page.evaluate((key) => localStorage.getItem(key), accountKey)).not.toBeNull();
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  expect(results).toHaveLength(10);
  writeFileSync(
    path.join(output, 'report.json'),
    JSON.stringify(
      {
        ticket: 'M4-WP12-v3',
        codeCommit,
        origin,
        nodeVersion: process.version,
        playwrightVersion: require('@playwright/test/package.json').version,
        browserVersion: browser.version(),
        browserChannel: 'chrome',
        gisHarness:
          'test-scoped callback script interception; production page loads official GIS URL',
        results,
        captures,
      },
      null,
      2,
    ) + '\n',
  );
});
