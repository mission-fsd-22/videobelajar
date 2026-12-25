const { test, expect } = require('@playwright/test');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const catalog = require('../data/course-catalog.json');

const accountKey = 'videobelajar.demoAccount.v1';
const markerKey = 'videobelajar.demoLoggedIn.v1';
const newsletterKey = 'videobelajar.newsletterEmails.v1';
const demo = {
  version: 1,
  name: 'Demo',
  email: 'demo@example.test',
  gender: 'Wanita',
  phone: '81234567890',
  password: 'sample-password',
};

test('WP-18 canonical production route, assets, state and boundaries', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { startServer } = await import('./serve.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async (credential) =>
      credential === 'accepted-credential' ? { sub: 'controlled-subject' } : null,
  }).listen({ port: 0 });
  const previousPort = process.env.M3_PORT;
  process.env.M3_PORT = '0';
  const harness = await startServer();
  if (previousPort === undefined) delete process.env.M3_PORT;
  else process.env.M3_PORT = previousPort;
  const harnessOrigin = `http://127.0.0.1:${harness.address().port}`;
  const output = path.resolve(process.env.M5_WP18_OUTPUT || 'test-results/m5-wp18');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const observations = [];
  const routeManifest = [];
  const browserName = `Chrome ${browser.version()}`;
  const raw = async (base, route, method = 'GET') => {
    const response = await fetch(base + route, { method, redirect: 'manual' });
    return {
      route,
      method,
      status: response.status,
      location: response.headers.get('location'),
      type: response.headers.get('content-type'),
      body: await response.text(),
    };
  };
  const capture = async (page, scenarioId, accountState, viewport, extra = {}) => {
    const evidencePath = `${scenarioId}.png`;
    await page.screenshot({ path: path.join(output, evidencePath), fullPage: true });
    observations.push({
      codeCommit,
      origin,
      browser: browserName,
      route: new URL(page.url()).pathname,
      method: 'GET',
      status: 200,
      location: null,
      accountState,
      viewport,
      scenarioId,
      result: 'pass',
      evidencePaths: [evidencePath],
      ...extra,
    });
  };

  try {
    for (const [label, base] of [
      ['production', origin],
      ['harness', harnessOrigin],
    ]) {
      for (const route of ['/', '/beranda/', '/beranda']) {
        for (const method of ['GET', 'HEAD']) {
          const result = await raw(base, route, method);
          expect(result.status).toBe(route === '/beranda' ? 200 : 302);
          expect(result.location).toBe(route === '/beranda' ? null : '/beranda');
          if (method === 'HEAD') expect(result.body).toBe('');
          else if (route === '/beranda') expect(result.body).toContain('<title>Beranda');
          routeManifest.push({ server: label, ...result, body: undefined });
        }
      }
      for (const route of [
        '/index.html',
        '/main.js',
        '/beranda/index.html',
        '/.git/config',
        '/server/app.mjs',
        '/assets/%2e%2e/server/app.mjs',
        '/%00',
        '/%5cserver%5capp.mjs',
        '/unknown',
      ]) {
        for (const method of ['GET', 'HEAD']) {
          const result = await raw(base, route, method);
          expect(result.status).toBe(404);
          routeManifest.push({ server: label, ...result, body: undefined });
        }
      }
      for (const route of [
        '/styles.css',
        '/beranda/beranda.css',
        '/beranda/beranda.js',
        '/data/course-catalog.json',
        '/assets/videobelajar-logo.svg',
        '/login/',
        '/register/',
      ]) {
        const result = await raw(base, route);
        expect(result.status).toBe(200);
        routeManifest.push({ server: label, ...result, body: undefined });
      }
      for (const method of ['POST', 'PUT']) {
        const result = await raw(base, '/beranda', method);
        expect(result.status).toBe(404);
        routeManifest.push({ server: label, ...result, body: undefined });
      }
    }
    for (const route of ['/api/auth/config', '/api/session']) {
      const result = await raw(origin, route);
      expect(result.status).toBe(200);
      routeManifest.push({ server: 'production', ...result, body: undefined });
    }

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 790, height: 782 },
      { width: 390, height: 844 },
    ]) {
      for (const accountState of ['public', 'demo']) {
        const context = await browser.newContext({ viewport });
        const failures = [];
        const loadedAssetPaths = [];
        context.on('response', (response) => {
          if (response.url().startsWith(origin)) {
            const assetPath = new URL(response.url()).pathname;
            if (response.status() >= 400) failures.push(`${response.status()} ${assetPath}`);
            else loadedAssetPaths.push(assetPath);
          }
        });
        const page = await context.newPage();
        page.on('pageerror', (error) => failures.push(`script ${error.message}`));
        try {
          await page.goto(origin + '/');
          await expect(page).toHaveURL(origin + '/beranda');
          const emptyStorage = await page.evaluate(
            ([account, marker, newsletter]) => ({
              account: localStorage.getItem(account),
              marker: localStorage.getItem(marker),
              newsletter: localStorage.getItem(newsletter),
            }),
            [accountKey, markerKey, newsletterKey],
          );
          expect(emptyStorage).toEqual({ account: null, marker: null, newsletter: null });
          if (accountState === 'demo') {
            await page.evaluate(
              ([account, marker, record]) => {
                localStorage.setItem(account, JSON.stringify(record));
                localStorage.setItem(marker, JSON.stringify({ version: 1, email: record.email }));
              },
              [accountKey, markerKey, demo],
            );
            await page.reload();
            await expect(page.locator('#demo-avatar')).toBeVisible();
          } else {
            await expect(page.locator('#demo-avatar')).toBeHidden();
          }
          await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
          await page.reload();
          await expect(page).toHaveURL(origin + '/beranda');
          await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
          await page.locator('.course-card').first().click();
          await expect(page.locator('#course-detail')).toBeVisible();
          await expect(page.locator('#detail-close')).toBeFocused();
          await page.keyboard.press('Escape');
          await expect(page.locator('.course-card').first()).toBeFocused();
          await page.locator('.course-tab[data-category-id="desain"]').click();
          expect(await page.locator('.course-card').count()).toBeGreaterThan(0);
          await page.locator('.course-tab[data-category-id="semua-kelas"]').click();
          await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
          await capture(page, `${accountState}-${viewport.width}`, accountState, viewport, {
            loadedAssetPaths: [...new Set(loadedAssetPaths)].sort(),
            courseCount: catalog.courses.length,
            popupAndCategory: 'pass',
          });
          expect(failures).toEqual([]);
          expect(loadedAssetPaths).toContain('/beranda/beranda.css');
          expect(loadedAssetPaths).toContain('/beranda/beranda.js');
          expect(loadedAssetPaths).toContain('/data/course-catalog.json');
          if (accountState === 'demo') {
            await page.locator('#demo-avatar').click();
            await page.locator('#logout-button').click();
            await expect(page.locator('#demo-avatar')).toBeHidden();
            expect(new URL(page.url()).pathname).toBe('/beranda');
            expect(await page.evaluate((key) => localStorage.getItem(key), markerKey)).toBeNull();
          }
        } finally {
          await context.close();
        }
      }
    }

    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      await context.route('**/data/course-catalog.json', (route) => route.fulfill({ status: 500 }));
      await page.goto(origin + '/beranda/');
      await expect(page).toHaveURL(origin + '/beranda');
      await expect(page.locator('#catalog-status')).toHaveText(
        'Koleksi course tidak dapat dimuat.',
      );
      await expect(page.locator('.course-card')).toHaveCount(0);
      await capture(page, 'failed-catalog', 'public', page.viewportSize());
      await context.unrouteAll();
      await page.reload();
      await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
      await capture(page, 'catalog-recovery', 'public', page.viewportSize());
      await context.route('**/data/course-catalog.json', (route) =>
        route.fulfill({ json: { categories: catalog.categories, courses: [] } }),
      );
      await page.reload();
      await expect(page.locator('#catalog-status')).toHaveText('Belum ada course tersedia.');
      await expect(page.locator('.course-card')).toHaveCount(0);
      await capture(page, 'empty-catalog', 'public', page.viewportSize());
    } finally {
      await context.close();
    }

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const accountContext = await browser.newContext({ viewport });
      await accountContext.route('https://accounts.google.com/gsi/client', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: `window.google={accounts:{id:{initialize(config){window.__gisCallback=config.callback},renderButton(node){const button=document.createElement('button');button.type='button';button.textContent='Google';node.append(button)}}}};`,
        }),
      );
      const accountPage = await accountContext.newPage();
      try {
        await accountPage.goto(origin + '/login/');
        await accountPage.locator('.brand').click();
        await expect(accountPage).toHaveURL(origin + '/beranda');
        await accountPage.evaluate(
          ([account, record]) => {
            localStorage.setItem(account, JSON.stringify(record));
          },
          [accountKey, demo],
        );
        await accountPage.goto(origin + '/login/');
        await accountPage.locator('#login-email').fill(demo.email);
        await accountPage.locator('#login-password').fill(demo.password);
        await accountPage.locator('.account-primary').click();
        await expect(accountPage).toHaveURL(origin + '/beranda');
        await expect(accountPage.locator('#demo-avatar')).toBeVisible();
        await capture(accountPage, `demo-login-${viewport.width}`, 'demo', viewport);
        await accountPage.goto(origin + '/register/');
        await expect(accountPage.locator('#signed-in-route')).toBeVisible();
        await accountPage.locator('.signed-in-link').click();
        await expect(accountPage).toHaveURL(origin + '/beranda');
        await accountPage.locator('#demo-avatar').click();
        await accountPage.locator('#logout-button').click();
        await expect(accountPage.locator('#demo-avatar')).toBeHidden();
        await accountPage.goto(origin + '/login/');
        await expect(accountPage.locator('#google-control button')).toBeVisible();
        await accountPage.evaluate(() =>
          globalThis.__gisCallback({ credential: 'accepted-credential' }),
        );
        await expect(accountPage).toHaveURL(origin + '/beranda');
        await expect(accountPage.locator('#demo-avatar')).toHaveAttribute(
          'aria-label',
          'Buka menu akun Google',
        );
        await capture(accountPage, `google-login-${viewport.width}`, 'google', viewport);
        await accountPage.reload();
        await expect(accountPage.locator('#demo-avatar')).toBeVisible();
        await accountPage.locator('#demo-avatar').click();
        await accountPage.locator('#logout-button').click();
        await expect(accountPage.locator('#demo-avatar')).toBeHidden();
        expect(new URL(accountPage.url()).pathname).toBe('/beranda');
      } finally {
        await accountContext.close();
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => harness.close(resolve));
  }
  writeFileSync(
    path.join(output, 'routes.json'),
    JSON.stringify({ codeCommit, routeManifest }, null, 2),
  );
  writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
});
