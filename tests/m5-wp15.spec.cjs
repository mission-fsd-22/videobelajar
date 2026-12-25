const { test, expect } = require('@playwright/test');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const catalog = require('../data/course-catalog.json');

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

test('WP-15 live category, interaction, failure, and account contract', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
  }).listen({ port: 0 });
  const output = path.resolve(process.env.M5_WP15_OUTPUT || 'test-results/m5-wp15');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const observations = [];

  async function contextFor(accountState, viewport) {
    const context = await browser.newContext({ viewport });
    if (accountState === 'demo') {
      await context.addInitScript(
        ([account, marker, record]) => {
          const seedKey = 'videobelajar.wp15DemoSeeded';
          if (sessionStorage.getItem(seedKey)) return;
          sessionStorage.setItem(seedKey, 'true');
          localStorage.setItem(account, JSON.stringify(record));
          localStorage.setItem(marker, JSON.stringify({ version: 1, email: record.email }));
        },
        [accountKey, markerKey, demo],
      );
    }
    return context;
  }

  async function selectedState(page) {
    return page.evaluate(() => ({
      tab: [...globalThis.document.querySelectorAll('.course-tab')]
        .filter((node) => node.getAttribute('aria-pressed') === 'true')
        .map((node) => node.dataset.categoryId),
      header: [...globalThis.document.querySelectorAll('#category-dropdown .category-choice')]
        .filter((node) => node.getAttribute('aria-current') === 'true')
        .map((node) => node.dataset.categoryId),
      footer: [...globalThis.document.querySelectorAll('#footer-categories .category-choice')]
        .filter((node) => node.getAttribute('aria-current') === 'true')
        .map((node) => node.dataset.categoryId),
    }));
  }

  async function observe(
    page,
    scenarioId,
    accountState,
    viewport,
    categoryId,
    failureState = null,
  ) {
    const capture =
      /(?:initial|header-desain|footer-semua-kelas|failure-|recovery-|empty-filter)$/.test(
        scenarioId,
      ) ||
      scenarioId.includes('failure-') ||
      scenarioId.includes('recovery-');
    const screenshot = `${scenarioId}.png`;
    if (capture) await page.screenshot({ path: path.join(output, screenshot), fullPage: true });
    observations.push({
      codeCommit,
      route: new URL(page.url()).pathname,
      origin,
      browser: `Chrome ${browser.version()}`,
      accountState,
      viewport,
      scenarioId,
      categoryId,
      visibleCourseIds: await page
        .locator('.course-card')
        .evaluateAll((nodes) => nodes.map((node) => node.dataset.courseId)),
      selectedState: await selectedState(page),
      failureState,
      status: await page.locator('#catalog-status').textContent(),
      evidencePaths: capture ? [screenshot] : ['observations.json'],
    });
  }

  try {
    for (const accountState of ['public', 'demo']) {
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        const context = await contextFor(accountState, viewport);
        const page = await context.newPage();
        try {
          await page.goto(origin + '/beranda');
          await expect(page.locator('.course-tab')).toHaveCount(catalog.categories.length);
          await expect(page.locator('#category-dropdown .category-choice')).toHaveCount(
            catalog.categories.length,
          );
          await expect(page.locator('#footer-categories .category-choice')).toHaveCount(
            catalog.categories.length,
          );
          for (const surface of [
            '.course-tab',
            '#category-dropdown .category-choice',
            '#footer-categories .category-choice',
          ]) {
            expect(await page.locator(surface).allTextContents()).toEqual(
              catalog.categories.map((category) => category.label),
            );
            expect(
              await page
                .locator(surface)
                .evaluateAll((nodes) => nodes.map((node) => node.dataset.categoryId)),
            ).toEqual(catalog.categories.map((category) => category.id));
          }
          await expect(page.locator('#category-toggle')).toBeVisible();
          await observe(
            page,
            `${accountState}-${viewport.width}-initial`,
            accountState,
            viewport,
            'semua-kelas',
          );

          const toggle = page.locator('#category-toggle');
          const nextSelector =
            accountState === 'demo'
              ? '#demo-avatar'
              : viewport.width < 768
                ? '.menu-toggle'
                : '.login-link';
          const nextControl = page.locator(nextSelector);
          const toggleBox = await toggle.boundingBox();
          const nextBox = await nextControl.boundingBox();
          expect(toggleBox.x).toBeLessThan(nextBox.x);
          expect(
            await toggle.evaluate(
              (node, selector) =>
                Boolean(
                  node
                    .closest('.header-category')
                    .compareDocumentPosition(globalThis.document.querySelector(selector)) &
                  globalThis.Node.DOCUMENT_POSITION_FOLLOWING,
                ),
              nextSelector,
            ),
          ).toBe(true);
          await toggle.hover();
          await expect(toggle).toHaveAttribute('aria-expanded', 'true');
          await page.screenshot({
            path: path.join(output, `${accountState}-${viewport.width}-header-hover-open.png`),
            fullPage: false,
          });
          await page.locator('#category-dropdown .category-choice').first().hover();
          await expect(page.locator('#category-dropdown')).toBeVisible();
          await page.locator('.brand').hover();
          await expect(page.locator('#category-dropdown')).toBeHidden();
          await toggle.click();
          await expect(page.locator('#category-dropdown')).toBeVisible();
          await expect(page.locator('#category-toggle')).toHaveAttribute('aria-expanded', 'true');
          await expect(
            page.locator('#category-dropdown .category-choice[aria-current="true"]'),
          ).toBeFocused();
          await page.keyboard.press('Escape');
          await expect(page.locator('#category-dropdown')).toBeHidden();
          await expect(page.locator('#category-toggle')).toBeFocused();
          await page.locator('#category-toggle').click();
          await page.locator('#catalog-heading').click();
          await expect(page.locator('#category-dropdown')).toBeHidden();

          for (const category of catalog.categories) {
            const id = category.id;
            const expected = catalog.courses
              .filter((course) => id === 'semua-kelas' || course.kategori === id)
              .map((course) => course.id);
            for (const surface of ['tab', 'header', 'footer']) {
              if (surface === 'tab')
                await page.locator(`.course-tab[data-category-id="${id}"]`).click();
              if (surface === 'header') {
                await page.locator('#category-toggle').click();
                if (id === 'pengembangan-diri') {
                  await page.screenshot({
                    path: path.join(output, `${accountState}-${viewport.width}-dropdown-open.png`),
                    fullPage: false,
                  });
                }
                await page
                  .locator(`#category-dropdown .category-choice[data-category-id="${id}"]`)
                  .focus();
                await page.keyboard.press('Enter');
                await expect(page.locator('#category-dropdown')).toBeHidden();
              }
              if (surface === 'footer') {
                const footer = page.locator('#footer-categories');
                if (!(await footer.isVisible()))
                  await page.locator('.footer-group').first().locator('summary').click();
                await footer.locator(`[data-category-id="${id}"]`).click();
              }
              await expect(page).toHaveURL(/#koleksi$/);
              expect(
                await page
                  .locator('.course-card')
                  .evaluateAll((nodes) => nodes.map((node) => node.dataset.courseId)),
              ).toEqual(expected);
              expect(await selectedState(page)).toEqual({ tab: [id], header: [id], footer: [id] });
              await observe(
                page,
                `${accountState}-${viewport.width}-${surface}-${id}`,
                accountState,
                viewport,
                id,
              );
            }
          }
          if (accountState === 'public') {
            if (viewport.width < 768) await page.locator('.menu-toggle').click();
            await expect(page.locator('.login-link')).toHaveAttribute('href', '/login');
            await expect(page.locator('.register-link')).toHaveAttribute('href', '/register');
            await page.locator('.login-link').click();
            await expect(page).toHaveURL(origin + '/login/');
            await page.goto(origin + '/beranda');
            if (viewport.width < 768) await page.locator('.menu-toggle').click();
            await page.locator('.register-link').click();
            await expect(page).toHaveURL(origin + '/register/');
          } else {
            await page.locator('#demo-avatar').click();
            await expect(page.locator('#logout-button')).toBeVisible();
            await page.locator('#logout-button').click();
            await expect(page.locator('.login-link')).toBeAttached();
            await expect(page.locator('#demo-avatar')).toBeHidden();
          }
        } finally {
          await context.close();
        }
      }
    }

    for (const failure of ['json', 'asset', 'invalid', 'empty']) {
      const viewport = { width: 390, height: 844 };
      const context = await contextFor('public', viewport);
      if (failure === 'json')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ status: 500, body: '' }),
        );
      if (failure === 'asset')
        await context.route('**/assets/course-cover-03.jpg', (route) =>
          route.fulfill({ status: 404, body: '' }),
        );
      if (failure === 'invalid')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({
            json: {
              categories: [{ id: 'semua-kelas', label: 'Semua Kelas' }],
              courses: [{ id: 'bad' }],
            },
          }),
        );
      if (failure === 'empty')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ json: { categories: catalog.categories, courses: [] } }),
        );
      const page = await context.newPage();
      try {
        await page.goto(origin + '/beranda');
        if (failure === 'empty') {
          await expect(page.locator('#catalog-status')).toHaveText('Belum ada course tersedia.');
          await expect(page.locator('#category-toggle')).toBeVisible();
          await page.locator('#category-toggle').click();
          await page.locator('#category-dropdown [data-category-id="desain"]').click();
          await expect(page.locator('#catalog-status')).toHaveText(
            'Belum ada course dalam kategori ini.',
          );
          await observe(page, 'empty-filter', 'public', viewport, 'desain', 'valid-empty');
        } else {
          await expect(page.locator('#catalog-status')).toHaveText(
            'Koleksi course tidak dapat dimuat.',
          );
          await expect(page.locator('#category-toggle')).toBeHidden();
          await expect(page.locator('.course-tab')).toHaveCount(0);
          await expect(page.locator('#footer-categories .category-choice')).toHaveCount(0);
          await expect(page.locator('.course-card')).toHaveCount(0);
          await observe(page, `failure-${failure}`, 'public', viewport, null, failure);
          await context.unrouteAll();
          await page.reload();
          await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
          await expect(page.locator('#category-toggle')).toBeVisible();
          await observe(page, `recovery-${failure}`, 'public', viewport, 'semua-kelas', null);
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
    server.close();
  }
});
