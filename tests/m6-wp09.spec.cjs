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
const imagePaths = [
  ...new Set(catalog.courses.flatMap((course) => [course.cover, course.instructorAvatar])),
];
const output = path.resolve(process.env.M6_WP09_OUTPUT || 'test-results/m6-wp09');
const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

test('WP-09 production catalog path and isolated failure matrix', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
  }).listen({ port: 0 });
  mkdirSync(output, { recursive: true });
  const observations = [];

  async function newContext(accountState, viewport) {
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

  async function record(page, scenario, accountState, viewport, responses, capture = false) {
    const screenshot = `${scenario}.png`;
    if (capture) await page.screenshot({ path: path.join(output, screenshot) });
    observations.push({
      codeCommit,
      origin,
      route: new URL(page.url()).pathname,
      browser: `Chrome ${browser.version()}`,
      viewport,
      accountState,
      scenario,
      courseIds: await page
        .locator('.course-card')
        .evaluateAll((nodes) => nodes.map((node) => node.dataset.courseId)),
      status: await page.locator('#catalog-status').textContent(),
      popupOpen: await page.locator('#course-detail').evaluate((node) => node.open),
      responses: [...responses],
      evidencePaths: capture ? [screenshot, 'observations.json'] : ['observations.json'],
    });
  }

  try {
    for (const accountState of ['public', 'demo']) {
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        const context = await newContext(accountState, viewport);
        const page = await context.newPage();
        const responses = [];
        page.on('response', (response) => {
          const url = new URL(response.url());
          if (url.pathname === '/data/course-catalog.json' || url.pathname.startsWith('/assets/')) {
            responses.push({
              path: url.pathname,
              status: response.status(),
              contentType: response.headers()['content-type'] || '',
              requestType: response.request().resourceType(),
            });
          }
        });
        try {
          for (const load of ['direct', 'reload']) {
            responses.length = 0;
            if (load === 'direct') await page.goto(origin + '/beranda');
            else await page.reload();
            await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
            expect(
              new Set(
                responses
                  .filter((entry) => entry.requestType === 'fetch')
                  .map((entry) => entry.path),
              ),
            ).toEqual(
              new Set(['/data/course-catalog.json', ...imagePaths.map((item) => `/${item}`)]),
            );
            expect(
              responses
                .filter((entry) => entry.requestType === 'fetch')
                .every(
                  (entry) =>
                    entry.status === 200 &&
                    (entry.path.endsWith('.json') || entry.contentType.startsWith('image/')),
                ),
            ).toBe(true);
            expect(responses.every((entry) => entry.path.startsWith('/'))).toBe(true);
            const assets = await page.locator('.course-card').evaluateAll((nodes) =>
              nodes.map((node) => ({
                id: node.dataset.courseId,
                cover: new URL(node.querySelector('.course-cover').src).pathname,
                avatar: new URL(node.querySelector('.instructor-avatar').src).pathname,
                coverDecoded: node.querySelector('.course-cover').naturalWidth > 0,
                avatarDecoded: node.querySelector('.instructor-avatar').naturalWidth > 0,
              })),
            );
            expect(assets).toEqual(
              catalog.courses.map((course) => ({
                id: course.id,
                cover: `/${course.cover}`,
                avatar: `/${course.instructorAvatar}`,
                coverDecoded: true,
                avatarDecoded: true,
              })),
            );
            await record(
              page,
              `${accountState}-${viewport.width}-${load}`,
              accountState,
              viewport,
              responses,
            );
          }
          await expect(
            page.locator(
              accountState === 'demo'
                ? '#demo-avatar'
                : viewport.width < 768
                  ? '.menu-toggle'
                  : '.login-link',
            ),
          ).toBeVisible();
          await page.locator('.course-tab[data-category-id="desain"]').click();
          expect(
            await page
              .locator('.course-card')
              .evaluateAll((nodes) => nodes.map((node) => node.dataset.courseId)),
          ).toEqual(
            catalog.courses
              .filter((course) => course.kategori === 'desain')
              .map((course) => course.id),
          );
          const card = page.locator('.course-card').first();
          await card.focus();
          await page.keyboard.press('Enter');
          await expect(page.locator('#course-detail')).toBeVisible();
          await expect(page.locator('#detail-close')).toBeFocused();
          const selected = catalog.courses.find((course) => course.kategori === 'desain');
          await expect(page.locator('#detail-title')).toHaveText(selected.title);
          await expect(page.locator('.detail-cover')).toHaveAttribute('src', `/${selected.cover}`);
          await expect(page.locator('#detail-content .instructor-avatar')).toHaveAttribute(
            'src',
            `/${selected.instructorAvatar}`,
          );
          expect(
            await page.locator('.detail-cover').evaluate((node) => node.naturalWidth),
          ).toBeGreaterThan(0);
          await record(
            page,
            `${accountState}-${viewport.width}-popup`,
            accountState,
            viewport,
            responses,
            true,
          );
          await page.keyboard.press('Escape');
          await expect(page.locator('#course-detail')).not.toBeVisible();
          await expect(card).toBeFocused();
          await card.click();
          await page.locator('#detail-close').click();
          await expect(page.locator('#course-detail')).not.toBeVisible();
          await expect(card).toBeFocused();
          await record(
            page,
            `${accountState}-${viewport.width}-closed`,
            accountState,
            viewport,
            responses,
          );
        } finally {
          await context.close();
        }
      }
    }

    for (const failure of [
      'missing-image',
      'wrong-mime',
      'corrupt-image',
      'failed-json',
      'invalid-json',
      'empty',
      'filtered-empty',
    ]) {
      const viewport = { width: 390, height: 844 };
      const context = await newContext('public', viewport);
      if (failure === 'missing-image')
        await context.route('**/assets/course-cover-03.jpg', (route) =>
          route.fulfill({ status: 404, body: '' }),
        );
      if (failure === 'wrong-mime')
        await context.route('**/assets/course-cover-03.jpg', (route) =>
          route.fulfill({ contentType: 'text/plain', body: 'not an image' }),
        );
      if (failure === 'corrupt-image')
        await context.route('**/assets/course-cover-03.jpg', (route) =>
          route.fulfill({ contentType: 'image/jpeg', body: 'corrupt image' }),
        );
      if (failure === 'failed-json')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ status: 500, body: '' }),
        );
      if (failure === 'invalid-json')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ json: { categories: catalog.categories, courses: [{ id: 'bad' }] } }),
        );
      if (failure === 'empty' || failure === 'filtered-empty')
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ json: { categories: catalog.categories, courses: [] } }),
        );
      const page = await context.newPage();
      const responses = [];
      page.on('response', (response) => {
        const url = new URL(response.url());
        if (url.pathname === '/data/course-catalog.json' || url.pathname.startsWith('/assets/'))
          responses.push({
            path: url.pathname,
            status: response.status(),
            contentType: response.headers()['content-type'] || '',
          });
      });
      try {
        await page.goto(origin + '/beranda');
        if (failure === 'filtered-empty') {
          await expect(page.locator('#catalog-status')).toHaveText('Belum ada course tersedia.');
          await page.locator('.course-tab[data-category-id="desain"]').click();
        }
        await expect(page.locator('#catalog-status')).toHaveText(
          failure === 'empty'
            ? 'Belum ada course tersedia.'
            : failure === 'filtered-empty'
              ? 'Belum ada course dalam kategori ini.'
              : 'Koleksi course tidak dapat dimuat.',
        );
        await expect(page.locator('.course-card')).toHaveCount(0);
        await expect(page.locator('#course-detail')).not.toBeVisible();
        await expect(page.locator('#detail-content')).toBeEmpty();
        await record(page, failure, 'public', viewport, responses, true);
        await context.unrouteAll();
        await page.reload();
        await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
        await page.locator('.course-card').first().click();
        await expect(page.locator('#course-detail')).toBeVisible();
        await record(page, `${failure}-recovery`, 'public', viewport, responses);
      } finally {
        await context.close();
      }
    }
  } finally {
    writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
    server.close();
  }
});
