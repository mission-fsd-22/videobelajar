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
const viewports = [
  { width: 1440, height: 900 },
  { width: 790, height: 782 },
  { width: 390, height: 844 },
  { width: 320, height: 700 },
];

test('WP-17 live card metadata contract', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
  }).listen({ port: 0 });
  const output = path.resolve(process.env.M5_WP17_OUTPUT || 'test-results/m5-wp17');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const observations = [];

  async function contextFor(accountState, viewport) {
    const context = await browser.newContext({ viewport });
    if (accountState === 'logged-in') {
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

  async function inspectCards(page, accountState, viewport, categoryId, courses) {
    const cards = page.locator('.course-card');
    expect(await cards.evaluateAll((nodes) => nodes.map((node) => node.dataset.courseId))).toEqual(
      courses.map((course) => course.id),
    );
    const visualIds = await cards.evaluateAll((nodes) =>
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
        ? [...courses].sort((a, b) => a.mobileOrder - b.mobileOrder).map((course) => course.id)
        : courses.map((course) => course.id),
    );
    for (const course of courses) {
      const target = page.locator(`.course-card[data-course-id="${course.id}"]`);
      const actual = await target.evaluate((node) => {
        const rating = node.querySelector('.course-rating');
        const value = node.querySelector('.rating-value');
        const price = node.querySelector('.course-price');
        const stars = [...node.querySelectorAll('.rating-star')];
        const rect = (element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return { x, y, width, height, right: x + width, bottom: y + height };
        };
        return {
          courseId: node.dataset.courseId,
          ratingText: value.textContent,
          priceText: price.textContent,
          starCount: stars.length,
          starSources: stars.map((star) => new URL(star.src).pathname),
          visible: [rating, value, price, ...stars].every((element) => {
            const style = globalThis.getComputedStyle(element);
            const box = element.getBoundingClientRect();
            return (
              style.display !== 'none' &&
              style.visibility === 'visible' &&
              Number(style.opacity) > 0 &&
              box.width > 0 &&
              box.height > 0
            );
          }),
          bounds: {
            card: rect(node),
            rating: rect(rating),
            value: rect(value),
            price: rect(price),
            stars: stars.map(rect),
          },
        };
      });
      expect(actual.ratingText).toBe(`${course.rating} (${course.reviewCount})`);
      expect(actual.priceText).toBe(course.priceLabel);
      expect(actual.starCount).toBe(5);
      expect(
        actual.starSources.every((source) =>
          /^\/assets\/rating-star-(full|half|empty)\.svg$/.test(source),
        ),
      ).toBe(true);
      expect(actual.visible).toBe(true);
      const { card: box, rating, value, price, stars } = actual.bounds;
      for (const child of [rating, value, price, ...stars]) {
        expect(child.x).toBeGreaterThanOrEqual(box.x - 0.5);
        expect(child.right).toBeLessThanOrEqual(box.right + 0.5);
        expect(child.y).toBeGreaterThanOrEqual(box.y - 0.5);
        expect(child.bottom).toBeLessThanOrEqual(box.bottom + 0.5);
      }
      const intersects = (a, b) =>
        a.x < b.right - 0.5 && b.x < a.right - 0.5 && a.y < b.bottom - 0.5 && b.y < a.bottom - 0.5;
      expect(intersects(rating, price)).toBe(false);
      expect(stars.some((star) => intersects(star, value))).toBe(false);
      expect(value.x).toBeGreaterThanOrEqual(stars.at(-1).right);
      const visualCapture = `${accountState}-${viewport.width}-${categoryId}-${course.id}.png`;
      await target.screenshot({ path: path.join(output, visualCapture) });
      observations.push({
        codeCommit,
        route: '/',
        browser: `Chrome ${browser.version()}`,
        viewport,
        accountState,
        categoryId,
        courseId: course.id,
        ratingText: actual.ratingText,
        priceText: actual.priceText,
        elementBounds: actual.bounds,
        visualCapture,
        result: 'PASS',
      });
    }
  }

  try {
    for (const accountState of ['public', 'logged-in']) {
      for (const viewport of viewports) {
        const context = await contextFor(accountState, viewport);
        const page = await context.newPage();
        const requests = [];
        page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`));
        try {
          await page.goto(origin + '/beranda');
          await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
          await expect(
            page.locator(
              accountState === 'logged-in'
                ? '#demo-avatar'
                : viewport.width < 768
                  ? '.menu-toggle'
                  : '.login-link',
            ),
          ).toBeVisible();
          const initialStorage = await page.evaluate(() => ({ ...localStorage }));
          await inspectCards(page, accountState, viewport, 'semua-kelas', catalog.courses);
          const initialRequests = requests.length;
          for (const category of catalog.categories.filter((item) => item.id !== 'semua-kelas')) {
            await page.locator(`.course-tab[data-category-id="${category.id}"]`).click();
            await inspectCards(
              page,
              accountState,
              viewport,
              category.id,
              catalog.courses.filter((course) => course.kategori === category.id),
            );
          }
          await page.locator('.course-tab[data-category-id="semua-kelas"]').click();
          const first = page.locator('.course-card').first();
          await first.click();
          await expect(page.locator('#detail-title')).toHaveText(catalog.courses[0].title);
          await expect(page.locator('.detail-summary span')).toHaveText(
            `${catalog.courses[0].rating} dari 5 (${catalog.courses[0].reviewCount} ulasan)`,
          );
          await expect(page.locator('.detail-summary strong')).toHaveText(
            catalog.courses[0].priceLabel,
          );
          await page.keyboard.press('Escape');
          await expect(first).toBeFocused();
          const second = page.locator('.course-card').nth(1);
          await second.focus();
          await page.keyboard.press('Enter');
          await expect(page.locator('#detail-title')).toHaveText(catalog.courses[1].title);
          await page.locator('#detail-close').click();
          await expect(second).toBeFocused();
          expect(requests.slice(initialRequests)).toEqual([]);
          expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(initialStorage);
        } finally {
          await context.close();
        }
      }
    }

    for (const scenario of ['empty', 'empty-filter', 'json', 'asset']) {
      const viewport = { width: 390, height: 844 };
      const context = await contextFor('public', viewport);
      if (scenario === 'empty' || scenario === 'empty-filter') {
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({
            json: {
              categories: catalog.categories,
              courses:
                scenario === 'empty'
                  ? []
                  : catalog.courses
                      .filter((course) => course.kategori !== 'desain')
                      .map((course, index) => ({ ...course, mobileOrder: index + 1 })),
            },
          }),
        );
      } else if (scenario === 'json') {
        await context.route('**/data/course-catalog.json', (route) =>
          route.fulfill({ status: 500, body: '' }),
        );
      } else {
        await context.route('**/assets/course-cover-03.jpg', (route) =>
          route.fulfill({ status: 404, body: '' }),
        );
      }
      const page = await context.newPage();
      try {
        await page.goto(origin + '/beranda');
        if (scenario === 'empty-filter')
          await page.locator('.course-tab[data-category-id="desain"]').click();
        const expectedStatus =
          scenario === 'empty-filter'
            ? 'Belum ada course dalam kategori ini.'
            : scenario === 'empty'
              ? 'Belum ada course tersedia.'
              : 'Koleksi course tidak dapat dimuat.';
        await expect(page.locator('#catalog-status')).toHaveText(expectedStatus);
        await expect(page.locator('.course-card')).toHaveCount(0);
        await expect(page.locator('#course-detail')).not.toBeVisible();
        await context.unrouteAll();
        await page.reload();
        await expect(page.locator('.course-card')).toHaveCount(catalog.courses.length);
        await inspectCards(page, 'public', viewport, `recovery-${scenario}`, catalog.courses);
        observations.push({
          codeCommit,
          route: '/',
          browser: `Chrome ${browser.version()}`,
          viewport,
          accountState: 'public',
          categoryId: scenario === 'empty-filter' ? 'desain' : 'semua-kelas',
          courseId: null,
          scenario,
          result: 'PASS',
          status: expectedStatus,
        });
      } finally {
        await context.close();
      }
    }
  } finally {
    writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
    server.close();
  }
});
