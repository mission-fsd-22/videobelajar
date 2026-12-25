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

test('WP-13 controlled transition and clean-state matrix', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async (credential) =>
      credential === 'accepted-credential' ? { sub: 'controlled-subject' } : null,
  }).listen({ port: 0 });
  const output = path.resolve(process.env.M4_WP13_OUTPUT || 'test-results/m4-wp13');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const results = [];
  const captures = [];

  const run = async (scenarioId, viewport, body) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const requests = [];
    context.on('response', (response) => {
      if (response.url().startsWith(origin + '/api/')) {
        requests.push({
          method: response.request().method(),
          path: new URL(response.url()).pathname,
          status: response.status(),
        });
      }
    });
    await context.route('https://accounts.google.com/gsi/client', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `window.google={accounts:{id:{initialize(config){window.__gisCallback=config.callback},renderButton(node,options){const button=document.createElement('button');button.type='button';button.textContent='Google';button.style.width=options.width+'px';node.append(button)}}}};`,
      }),
    );
    const capture = async (name) => {
      const file = `${name}.png`;
      await page.screenshot({ path: path.join(output, file), fullPage: true });
      const sessionAuthenticated = (await (await page.request.get(origin + '/api/session')).json())
        .authenticated;
      const demoMarkerPresent = await page.evaluate(
        (key) => !!localStorage.getItem(key),
        markerKey,
      );
      captures.push({
        file,
        route: new URL(page.url()).pathname,
        viewport,
        sessionAuthenticated,
        demoMarkerPresent,
        uiState: (await page.locator('#demo-avatar').count()) ? 'header-rendered' : 'no-avatar',
        codeCommit,
      });
    };
    try {
      await body(page, capture);
      results.push({ scenarioId, viewport, requests, result: 'pass' });
    } finally {
      await context.close();
    }
  };

  try {
    await run(
      'clean-public-and-demo-registration',
      { width: 1440, height: 900 },
      async (page, capture) => {
        await page.goto(origin + '/beranda');
        await expect(page.locator('.login-link')).toBeVisible();
        await expect(page.locator('.register-link')).toBeVisible();
        await expect(
          page.request.get(origin + '/api/session').then((response) => response.json()),
        ).resolves.toEqual({
          authenticated: false,
        });
        await capture('public-clean-desktop');
        await page.goto(origin + '/register/');
        await page.locator('#register-name').fill(demo.name);
        await page.locator('#register-email').fill(demo.email);
        await page.locator('#register-phone').fill(demo.phone);
        await page.locator('#register-password').fill(demo.password);
        await page.locator('#register-confirmation').fill(demo.password);
        await page.locator('#register-gender').selectOption('Wanita');
        await page.locator('#register-form button[type="submit"]').click();
        await expect(page.locator('#register-feedback')).toContainText('Berhasil');
        expect(await page.evaluate((key) => localStorage.getItem(key), markerKey)).toBeNull();
        await capture('registered-public-desktop');
      },
    );

    await run(
      'demo-to-google-guard-then-google-session-and-logout',
      { width: 390, height: 844 },
      async (page, capture) => {
        await page.goto(origin + '/login/');
        await page.evaluate(
          ([key, record]) => localStorage.setItem(key, JSON.stringify(record)),
          [accountKey, demo],
        );
        await page.locator('#login-email').fill(demo.email);
        await page.locator('#login-password').fill(demo.password);
        await page.locator('#login-form button[type="submit"]').click();
        await expect(page).toHaveURL(origin + '/beranda');
        await expect(page.locator('#demo-avatar')).toBeVisible();
        await capture('demo-signed-in-mobile');
        await page.goto(origin + '/register/');
        await expect(page.locator('#signed-in-route')).toBeVisible();
        await expect(page.locator('#google-control')).toBeEmpty();
        await page.locator('.signed-in-link').click();
        await page.locator('#demo-avatar').click();
        await page.locator('#logout-button').click();
        await page.locator('.menu-toggle').click();
        await expect(page.locator('.login-link')).toBeVisible();
        expect(await page.evaluate((key) => localStorage.getItem(key), accountKey)).not.toBeNull();
        await page.goto(origin + '/login/');
        await expect.poll(() => page.evaluate(() => typeof window.__gisCallback)).toBe('function');
        await page.evaluate(() => window.__gisCallback({ credential: 'accepted-credential' }));
        await expect(page).toHaveURL(origin + '/beranda');
        await expect(page.locator('#demo-avatar')).toHaveAttribute(
          'aria-label',
          'Buka menu akun Google',
        );
        await page.reload();
        await expect(page.locator('#demo-avatar')).toHaveAttribute(
          'aria-label',
          'Buka menu akun Google',
        );
        await capture('google-session-after-reload-mobile');
        await page.goto(origin + '/login/');
        await expect(page.locator('#signed-in-route')).toBeVisible();
        await page.locator('.signed-in-link').click();
        await page.locator('#demo-avatar').click();
        await page.locator('#logout-button').click();
        await expect(page.locator('#demo-avatar')).toBeHidden();
        await page.reload();
        await expect(page.locator('#demo-avatar')).toBeHidden();
        expect(await page.evaluate((key) => localStorage.getItem(key), accountKey)).not.toBeNull();
        await capture('public-after-google-logout-mobile');
      },
    );

    await run(
      'google-to-demo-guard-and-legacy-overlap',
      { width: 1440, height: 900 },
      async (page, capture) => {
        await page.goto(origin + '/register/');
        await expect.poll(() => page.evaluate(() => typeof window.__gisCallback)).toBe('function');
        await page.evaluate(() => window.__gisCallback({ credential: 'accepted-credential' }));
        await expect(page).toHaveURL(origin + '/beranda');
        await page.goto(origin + '/register/');
        await expect(page.locator('#signed-in-route')).toBeVisible();
        await expect(page.locator('#register-form')).toBeHidden();
        await capture('google-register-guard-desktop');
        await page.goto(origin + '/beranda');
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
        expect(await page.evaluate((key) => localStorage.getItem(key), markerKey)).toBeNull();
        expect(await page.evaluate((key) => localStorage.getItem(key), accountKey)).not.toBeNull();
        expect(await (await page.request.get(origin + '/api/session')).json()).toEqual({
          authenticated: false,
        });
        await capture('public-after-overlap-logout-desktop');
      },
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  writeFileSync(
    path.join(output, 'report.json'),
    JSON.stringify(
      {
        ticket: 'M4-WP13',
        testKind: 'controlled local browser contract proof; no real Google account',
        codeCommit,
        origin,
        nodeVersion: process.version,
        playwrightVersion: require('@playwright/test/package.json').version,
        browserVersion: browser.version(),
        results,
        captures,
      },
      null,
      2,
    ) + '\n',
  );
  expect(results).toHaveLength(3);
});
