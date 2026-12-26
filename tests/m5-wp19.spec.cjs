const { test, expect } = require('@playwright/test');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const demo = {
  version: 1,
  name: 'Demo',
  email: 'demo@example.test',
  gender: 'Wanita',
  phone: '81234567890',
  password: 'sample-password',
};

test('WP-19 production pages share header and preserve controls at both viewports', async ({
  browser,
}) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
    documentFault: ({ pathname }) =>
      pathname === '/controlled-500' ? 500 : pathname === '/controlled-502' ? 502 : undefined,
  }).listen({ port: 0 });
  const output = path.resolve(process.env.M5_WP19_OUTPUT || 'test-results/m5-wp19');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const observations = [];
  const network = [];
  const consoleMessages = [];
  const browserName = `Chrome ${browser.version()}`;
  try {
    for (const [viewportName, viewport] of [
      ['desktop', { width: 1280, height: 800 }],
      ['mobile', { width: 390, height: 844 }],
    ]) {
      for (const accountState of ['Public', 'Logged in']) {
        const context = await browser.newContext({ viewport });
        if (accountState === 'Logged in') {
          await context.addInitScript((record) => {
            const seedKey = 'videobelajar.wp19DemoSeeded';
            if (sessionStorage.getItem(seedKey)) return;
            sessionStorage.setItem(seedKey, 'true');
            localStorage.setItem('videobelajar.demoAccount.v1', JSON.stringify(record));
            localStorage.setItem(
              'videobelajar.demoLoggedIn.v1',
              JSON.stringify({ version: 1, email: record.email }),
            );
          }, demo);
        }
        const page = await context.newPage();
        page.on('pageerror', (error) =>
          consoleMessages.push({
            viewportName,
            accountState,
            kind: 'pageerror',
            message: error.message,
          }),
        );
        page.on('console', (message) => {
          if (message.type() === 'error')
            consoleMessages.push({
              viewportName,
              accountState,
              kind: 'console',
              message: message.text(),
            });
        });
        page.on('response', (response) => {
          const url = new URL(response.url());
          if (url.origin === origin)
            network.push({
              viewportName,
              accountState,
              path: url.pathname,
              status: response.status(),
              type: response.headers()['content-type'] || null,
            });
        });
        const capture = async (route, scenarioId, status) => {
          const response = await page.goto(origin + route);
          expect(response.status()).toBe(status);
          await expect(page.locator('.site-header .brand')).toBeVisible();
          const screenshot = `${scenarioId}.png`;
          await page.screenshot({ path: path.join(output, screenshot), fullPage: true });
          observations.push({
            codeCommit,
            origin,
            browser: browserName,
            route,
            method: 'GET',
            actualStatus: status,
            contentType: response.headers()['content-type'],
            accountState,
            viewport,
            scenarioId,
            result: 'pass',
            evidencePaths: [screenshot],
            htmlAndHeaderAssetPaths: [
              route,
              '/header.js',
              '/styles.css',
              '/beranda/beranda.css',
              '/assets/videobelajar-logo.svg',
            ],
          });
        };
        await capture('/missing-page', `${viewportName}-${accountState}-404`, 404);
        await expect(page.locator('.error-code')).toHaveText('404');
        await expect(page.locator('.error-action')).toHaveAttribute('href', '/beranda');
        const layout = await page.evaluate(() => {
          const header = document.querySelector('.site-header').getBoundingClientRect();
          const code = document.querySelector('.error-code').getBoundingClientRect();
          const title = document.querySelector('.error-main h1').getBoundingClientRect();
          const description = document
            .querySelector('.error-main > p:not(.error-code)')
            .getBoundingClientRect();
          const action = document.querySelector('.error-action').getBoundingClientRect();
          return {
            pageWidth: document.documentElement.scrollWidth,
            viewportWidth: innerWidth,
            ordered:
              header.bottom <= code.top &&
              code.bottom <= title.top &&
              title.bottom <= description.top &&
              description.bottom <= action.top,
            actionVisible: action.left >= 0 && action.right <= innerWidth,
          };
        });
        expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth);
        expect(layout.ordered).toBe(true);
        expect(layout.actionVisible).toBe(true);
        await page.keyboard.press('Tab');
        await expect(page.locator('.site-header .brand')).toBeFocused();
        if (accountState === 'Public') {
          await expect(page.locator('#demo-avatar')).toBeHidden();
          if (viewportName === 'mobile') {
            await page.locator('.menu-toggle').click();
            await expect(page.locator('#public-links')).toBeVisible();
          } else await expect(page.locator('#public-links')).toBeVisible();
          const stored = await page.evaluate(() => Object.keys(localStorage));
          expect(stored).toEqual([]);
          await page.locator('.login-link').click();
          await expect(page).toHaveURL(origin + '/login/');
          await page.goto(origin + '/missing-page');
          if (viewportName === 'mobile') await page.locator('.menu-toggle').click();
          await page.locator('.register-link').click();
          await expect(page).toHaveURL(origin + '/register/');
          await page.goto(origin + '/missing-page');
        } else await expect(page.locator('#demo-avatar')).toBeVisible();
        await page.locator('.error-action').click();
        await expect(page).toHaveURL(origin + '/beranda');
        await expect(page.locator('#course-cards > *')).toHaveCount(9);
        await capture('/beranda', `${viewportName}-${accountState}-beranda`, 200);
        await expect(page.locator('#header-category')).toBeVisible();
        await page.locator('#category-toggle').click();
        await expect(page.locator('#category-dropdown .category-choice')).not.toHaveCount(0);
        await page.locator('#category-dropdown .category-choice').nth(1).click();
        await expect(page.locator('#course-tabs button[aria-pressed="true"]')).toHaveCount(1);
        await page.locator('#course-tabs button').first().click();
        await expect(page.locator('#course-cards > *')).toHaveCount(9);
        for (const route of ['/login', '/register']) {
          await capture(route, `${viewportName}-${accountState}-${route.slice(1)}`, 200);
          await expect(page.locator('.site-header .brand')).toHaveAttribute('href', '/beranda');
          await expect(page.locator('.site-header')).toHaveCount(1);
        }
        if (accountState === 'Public') {
          await capture('/controlled-500', `${viewportName}-Public-500`, 500);
          await expect(page.locator('.error-code')).toHaveText('500');
          await capture('/controlled-502', `${viewportName}-Public-502`, 502);
          await expect(page.locator('.error-code')).toHaveText('502');
          await page.route('**/data/course-catalog.json', (route) =>
            route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
          );
          await page.goto(origin + '/beranda');
          await expect(page.locator('#header-category')).toBeHidden();
          await expect(page.locator('#course-cards > *')).toHaveCount(0);
          await page.unroute('**/data/course-catalog.json');
          await page.reload();
          await expect(page.locator('#course-cards > *')).toHaveCount(9);
          observations.push({
            codeCommit,
            origin,
            browser: browserName,
            route: '/beranda',
            method: 'GET',
            actualStatus: 200,
            contentType: 'text/html; charset=utf-8',
            accountState,
            viewport,
            scenarioId: `${viewportName}-catalog-failure-recovery`,
            result: 'pass',
            evidencePaths: [],
            htmlAndHeaderAssetPaths: ['/beranda', '/data/course-catalog.json', '/header.js'],
          });
        } else {
          await page.goto(origin + '/beranda');
          await expect(page.locator('#demo-avatar')).toBeVisible();
          await page.locator('#demo-avatar').click();
          await expect(page.locator('#logout-button')).toBeVisible();
          await page.locator('#logout-button').click();
          await expect(page.locator('#demo-avatar')).toBeHidden();
        }
        await context.close();
      }
    }
    expect(consoleMessages.filter((item) => item.kind === 'pageerror')).toEqual([]);
    writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
    writeFileSync(path.join(output, 'network.json'), JSON.stringify(network, null, 2));
    writeFileSync(path.join(output, 'console.json'), JSON.stringify(consoleMessages, null, 2));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
