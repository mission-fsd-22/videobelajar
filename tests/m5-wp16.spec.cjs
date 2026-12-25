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

test('WP-16 live course detail contract', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
  }).listen({ port: 0 });
  const output = path.resolve(process.env.M5_WP16_OUTPUT || 'test-results/m5-wp16');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const observations = [];

  async function contextFor(accountState, viewport) {
    const context = await browser.newContext({ viewport });
    if (accountState === 'demo') {
      await context.addInitScript(
        ([account, marker, record]) => {
          localStorage.setItem(account, JSON.stringify(record));
          localStorage.setItem(marker, JSON.stringify({ version: 1, email: record.email }));
        },
        [accountKey, markerKey, demo],
      );
    }
    return context;
  }

  async function observe(page, scenarioId, accountState, viewport, extra = {}, screenshot = false) {
    const name = `${scenarioId}.png`;
    if (screenshot) await page.screenshot({ path: path.join(output, name) });
    observations.push({
      codeCommit,
      route: new URL(page.url()).pathname,
      origin,
      browser: `Chrome ${browser.version()}`,
      accountState,
      viewport,
      scenarioId,
      ...extra,
      evidencePaths: screenshot ? [name, 'observations.json'] : ['observations.json'],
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
        const requests = [];
        page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`));
        try {
          await page.goto(origin + '/beranda');
          await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
          await expect(page.locator('#course-detail')).not.toBeVisible();
          await expect(
            page.locator(
              accountState === 'demo'
                ? '#demo-avatar'
                : viewport.width < 768
                  ? '.menu-toggle'
                  : '.login-link',
            ),
          ).toBeVisible();
          const initialIds = await page
            .locator('.course-card')
            .evaluateAll((nodes) => nodes.map((node) => node.dataset.courseId));
          expect(initialIds).toEqual(catalog.courses.map((course) => course.id));
          const visualIds = await page
            .locator('.course-card')
            .evaluateAll((nodes) =>
              [...nodes]
                .sort(
                  (a, b) =>
                    Number(globalThis.getComputedStyle(a).order) -
                    Number(globalThis.getComputedStyle(b).order),
                )
                .map((node) => node.dataset.courseId),
            );
          expect(visualIds).toEqual(
            viewport.width < 768
              ? [...catalog.courses]
                  .sort((a, b) => a.mobileOrder - b.mobileOrder)
                  .map((course) => course.id)
              : initialIds,
          );
          await page.locator('.course-tab').last().focus();
          await page.keyboard.press('Tab');
          await expect(page.locator('.course-card').first()).toBeFocused();
          expect(
            await page
              .locator('.course-card')
              .first()
              .evaluate((node) => node.matches(':focus-visible')),
          ).toBe(true);
          const requestCount = requests.length;
          for (const [index, course] of catalog.courses.entries()) {
            const card = page.locator(`.course-card[data-course-id="${course.id}"]`);
            if (index === 0) await card.click();
            else {
              await card.focus();
              await expect(card).toBeFocused();
              await page.keyboard.press(index % 2 ? 'Enter' : 'Space');
            }
            const dialog = page.locator('#course-detail');
            await expect(dialog).toBeVisible();
            await expect(page.locator('#detail-close')).toBeFocused();
            await expect(dialog.locator('#detail-title')).toHaveText(course.title);
            await expect(dialog.locator('.detail-description')).toHaveText(course.description);
            await expect(dialog.locator('.detail-instructor strong')).toHaveText(
              course.instructorName,
            );
            await expect(dialog.locator('.detail-instructor span')).toHaveText(
              course.instructorRole,
            );
            await expect(dialog.locator('.detail-cover')).toHaveAttribute(
              'src',
              `/${course.cover}`,
            );
            await expect(dialog.locator('.detail-summary span')).toHaveText(
              `${course.rating} dari 5 (${course.reviewCount} ulasan)`,
            );
            await expect(dialog.locator('.detail-summary strong')).toHaveText(course.priceLabel);
            const size = await dialog.boundingBox();
            expect(size.x).toBeGreaterThanOrEqual(0);
            expect(size.x + size.width).toBeLessThanOrEqual(viewport.width);
            expect(size.y).toBeGreaterThanOrEqual(0);
            expect(size.y + size.height).toBeLessThanOrEqual(viewport.height);
            await observe(
              page,
              `${accountState}-${viewport.width}-${course.id}`,
              accountState,
              viewport,
              {
                courseId: course.id,
                displayedFields: ['cover', 'title', 'description', 'instructor', 'rating', 'price'],
                dismissalMethod: index % 2 ? 'Escape' : 'close-button',
                focusTarget: course.id,
                failureState: null,
              },
              index === 0,
            );
            if (index % 2) await page.keyboard.press('Escape');
            else await page.locator('#detail-close').click();
            await expect(dialog).not.toBeVisible();
            await expect(card).toBeFocused();
          }
          expect(requests.slice(requestCount)).toEqual([]);
          await page.locator('.course-tab[data-category-id="desain"]').click();
          const filtered = catalog.courses.filter((course) => course.kategori === 'desain');
          expect(
            await page
              .locator('.course-card')
              .evaluateAll((nodes) => nodes.map((node) => node.dataset.courseId)),
          ).toEqual(filtered.map((course) => course.id));
          await page.locator('.course-card').first().click();
          await expect(page.locator('#detail-title')).toHaveText(filtered[0].title);
          await observe(
            page,
            `${accountState}-${viewport.width}-filtered`,
            accountState,
            viewport,
            { courseId: filtered[0].id, failureState: null },
            true,
          );
          await page.keyboard.press('Escape');
          await expect(page.locator('.course-card').first()).toBeFocused();
          await page.locator('.course-tab[data-category-id="semua-kelas"]').click();
          await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
          if (accountState === 'public') {
            if (viewport.width < 768) await page.locator('.menu-toggle').click();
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
            await expect(page.locator('#demo-avatar')).toBeHidden();
          }
        } finally {
          await context.close();
        }
      }
    }

    for (const failure of ['empty', 'json', 'invalid', 'asset']) {
      const viewport = { width: 390, height: 844 };
      const context = await contextFor('public', viewport);
      if (failure === 'empty')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ json: { categories: catalog.categories, courses: [] } }),
        );
      if (failure === 'json')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ status: 500, body: '' }),
        );
      if (failure === 'invalid')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ json: { categories: catalog.categories, courses: [{ id: 'bad' }] } }),
        );
      if (failure === 'asset')
        await context.route('**/assets/course-cover-03.jpg', (route) =>
          route.fulfill({ status: 404, body: '' }),
        );
      const page = await context.newPage();
      try {
        await page.goto(origin + '/beranda');
        await expect(page.locator('#catalog-status')).toHaveText(
          failure === 'empty' ? 'Belum ada course tersedia.' : 'Koleksi course tidak dapat dimuat.',
        );
        await expect(page.locator('.course-card')).toHaveCount(0);
        await expect(page.locator('#course-detail')).not.toBeVisible();
        await observe(
          page,
          `failure-${failure}`,
          'public',
          viewport,
          { failureState: failure },
          true,
        );
        await context.unrouteAll();
        await page.reload();
        await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
        await page.locator('.course-card').first().click();
        await expect(page.locator('#course-detail')).toBeVisible();
        await observe(
          page,
          `recovery-${failure}`,
          'public',
          viewport,
          { courseId: catalog.courses[0].id, failureState: null },
          true,
        );
      } finally {
        await context.close();
      }
    }
  } finally {
    writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
    server.close();
  }
});
