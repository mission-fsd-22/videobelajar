const { test, expect } = require('@playwright/test');
const { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.resolve(process.env.M3_OUTPUT_DIR || path.join(root, 'test-results', 'm3'));
const origin = `http://127.0.0.1:${process.env.M3_PORT || 4173}`;
const accountKey = 'videobelajar.demoAccount.v1';
const markerKey = 'videobelajar.demoLoggedIn.v1';
const fixture = JSON.parse(readFileSync(path.join(root, 'data/course-catalog.json'), 'utf8'));
const user = {
  name: 'Demo Siswa',
  email: 'm3@example.test',
  gender: 'Wanita',
  phone: '81234567890',
  password: 'example-password',
  passwordConfirmation: 'example-password',
};
const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };

test('M3-WP05 same-origin evidence', async ({ browser }) => {
  const server =
    process.env.M4_WP11_SERVER === '1'
      ? (
          await (
            await import('../server/app.mjs')
          )
            .createAppServer({
              clientId: 'controlled-client.example.test',
              verifyCredential: async () => {
                throw new Error('No Google credential in M3 regression');
              },
            })
            .listen({ port: Number(process.env.M3_PORT || 4173) })
        ).server
      : await (await import('./serve.mjs')).startServer();
  mkdirSync(output, { recursive: true });
  const report = {
    ticket: 'M3-WP05',
    codeCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    origin,
    nodeVersion: process.version,
    playwrightVersion: require('@playwright/test/package.json').version,
    browserVersion: browser.version(),
    browserChannel: 'chrome',
    viewports,
    scenarios: [],
    images: [],
    discrepancies: [
      {
        discrepancyId: 'D-05-01',
        reference: 'docs/requirement/beranda-mobile.png',
        websiteCapture: 'beranda-logged-in-mobile.png',
        observation:
          'Reference mobile header shows a menu icon; the current Logged in capture shows an avatar. M2-WP04 clarification accepts the avatar behavior. WP-06 owns visual disposition.',
        status: 'candidate',
      },
      {
        discrepancyId: 'D-05-02',
        reference: 'docs/requirement/beranda-mobile.png',
        websiteCapture: 'beranda-logged-in-mobile.png',
        observation:
          'Reference mobile footer repeats Perusahaan in the first two group labels; the current capture shows Kategori then Perusahaan. WP-06 should compare against the accepted content rules.',
        status: 'candidate',
      },
    ],
    runtimeDivergence:
      process.version === 'v24.24.0'
        ? 'none'
        : `Node ${process.version} differs from Stack v2 24.24.0; Playwright Test 1.66.1 executes on Node 24.x.`,
  };
  const failures = [];
  const record = async (id, viewport, storageSetup, body, options = {}) => {
    const context = await browser.newContext({ viewport: viewports[viewport] });
    const requests = [];
    context.on('request', (request) => requests.push(request.url()));
    if (options.initScript) await context.addInitScript(options.initScript);
    const page = await context.newPage();
    const entry = {
      scenarioId: id,
      viewport,
      storageSetup,
      result: 'pass',
      requests: [],
      observations: {},
      screenshotPaths: [],
    };
    try {
      await test.step(id, async () => {
        entry.observations = await body(page, context, entry);
      });
      expect(
        requests
          .filter((url) => /^https?:/.test(url))
          .every(
            (url) =>
              url.startsWith(origin + '/') ||
              url.startsWith('https://accounts.google.com/gsi/') ||
              url.startsWith('https://ssl.gstatic.com/_/gsi/'),
          ),
      ).toBeTruthy();
    } catch (error) {
      entry.result = 'fail';
      entry.error = String(error.message || error).slice(0, 1200);
      failures.push(id);
    } finally {
      entry.requests = [...new Set(requests)];
      report.scenarios.push(entry);
      await context.close();
    }
  };
  const shot = async (page, entry, name) => {
    const file = `${name}.png`;
    await page.screenshot({ path: path.join(output, file), fullPage: true });
    entry.screenshotPaths.push(file);
    report.images.push({
      scenarioId: entry.scenarioId,
      path: file,
      viewport: entry.viewport,
      state: name,
      codeCommit: report.codeCommit,
      origin,
      browserVersion: report.browserVersion,
    });
  };
  const home = async (page) => {
    await page.goto(origin + '/beranda');
    await expect(page.locator('.course-card')).toHaveCount(9);
  };
  const register = async (page, gender = 'Wanita') => {
    await page.goto(origin + '/register');
    for (const [name, value] of Object.entries({ ...user, gender })) {
      if (name === 'gender') await page.locator(`[name="${name}"]`).selectOption(value);
      else await page.locator(`[name="${name}"]`).fill(value);
    }
    await page.locator('.account-primary').click();
    await expect(page.locator('#register-feedback')).toBeVisible();
  };
  const login = async (page, email = user.email, password = user.password) => {
    await page.goto(origin + '/login');
    await page.locator('[name="email"]').fill(email);
    await page.locator('[name="password"]').fill(password);
    await page.locator('.account-primary').click();
  };
  const state = async (page) =>
    page.evaluate(
      ([ak, mk]) => ({
        pathname: location.pathname,
        accountPresent: !!localStorage.getItem(ak),
        markerPresent: !!localStorage.getItem(mk),
        avatar: !document.querySelector('#demo-avatar')?.hidden,
        publicLinks: !document.querySelector('#public-links')?.hidden,
        feedback: document.querySelector('#register-feedback, #login-feedback')?.textContent || '',
      }),
      [accountKey, markerKey],
    );
  const checkCatalog = async (page, entry, prefix) => {
    const response = await page.request.get(origin + '/data/course-catalog.json');
    expect(response.ok()).toBeTruthy();
    expect(await response.json()).toEqual(fixture);
    const ids = new Set(fixture.categories.map((item) => item.id));
    expect(fixture.courses.every((item) => ids.has(item.kategori))).toBeTruthy();
    const observations = [];
    for (const category of fixture.categories) {
      const tab = page.locator(`.course-tab[data-category-id="${category.id}"]`);
      await tab.click();
      await expect(tab).toHaveAttribute('aria-pressed', 'true');
      const cards = await page.locator('.course-card').evaluateAll((nodes) =>
        nodes.map((node) => ({
          id: node.dataset.courseId,
          kategori: node.dataset.kategori,
          title: node.querySelector('.course-title')?.textContent,
          description: node.querySelector('.course-description')?.textContent,
          instructorName: node.querySelector('.course-instructor strong')?.textContent,
          instructorRole: node.querySelector('.course-instructor span')?.textContent,
          priceLabel: node.querySelector('.course-price')?.textContent,
          cover: new URL(node.querySelector('.course-cover')?.src).pathname.slice(1),
          instructorAvatar: new URL(node.querySelector('.instructor-avatar')?.src).pathname.slice(
            1,
          ),
          order: Number(getComputedStyle(node).order),
        })),
      );
      const expected = fixture.courses.filter(
        (item) => category.id === 'semua-kelas' || item.kategori === category.id,
      );
      expect(cards.map((card) => card.id)).toEqual(expected.map((item) => item.id));
      expect(cards.map((card) => card.title)).toEqual(expected.map((item) => item.title));
      for (let i = 0; i < cards.length; i++) {
        for (const field of [
          'description',
          'instructorName',
          'instructorRole',
          'priceLabel',
          'cover',
          'instructorAvatar',
        ])
          expect(cards[i][field]).toBe(expected[i][field]);
      }
      expect(
        cards.every((card) => category.id === 'semua-kelas' || card.kategori === category.id),
      ).toBeTruthy();
      if (category.id === 'semua-kelas') {
        const visual = [...cards].sort((a, b) => a.order - b.order).map((card) => card.id);
        expect(visual).toEqual(
          entry.viewport === 'mobile'
            ? [...fixture.courses]
                .sort((a, b) => a.mobileOrder - b.mobileOrder)
                .map((item) => item.id)
            : fixture.courses.map((item) => item.id),
        );
      }
      observations.push({
        categoryId: category.id,
        visibleIds: cards.map((card) => card.id),
        count: cards.length,
      });
      if (category.id === 'desain')
        await shot(page, entry, `${prefix}-selected-desain-${entry.viewport}`);
    }
    await page.locator('.course-tab[data-category-id="semua-kelas"]').click();
    await expect(page.locator('.course-card')).toHaveCount(9);
    return observations;
  };

  try {
    for (const viewport of Object.keys(viewports)) {
      await record(
        `public-${viewport}`,
        viewport,
        'fresh context, empty storage',
        async (page, context, entry) => {
          await home(page);
          const initial = await state(page);
          expect(initial.accountPresent || initial.markerPresent || initial.avatar).toBeFalsy();
          await shot(page, entry, `beranda-public-${viewport}`);
          const catalog = await checkCatalog(page, entry, 'public');
          if (viewport === 'mobile') await page.locator('.menu-toggle').click();
          await page.locator('.login-link').click();
          await expect(page).toHaveURL(origin + '/login/');
          await shot(page, entry, `login-${viewport}`);
          await page.locator('a[href="/register"]').click();
          await expect(page).toHaveURL(origin + '/register/');
          await shot(page, entry, `register-${viewport}`);
          await page.locator('a[href="/login"]').click();
          await expect(page).toHaveURL(origin + '/login/');
          await page.locator('a[href="/beranda"]').first().click();
          await expect(page).toHaveURL(origin + '/beranda');
          return {
            initial,
            catalog,
            routeSequence: ['/beranda', '/login/', '/register/', '/login/', '/beranda'],
          };
        },
      );
      await record(
        `flow-${viewport}`,
        viewport,
        'fresh context; account created by Register form',
        async (page, context, entry) => {
          await register(page, viewport === 'mobile' ? 'Pria' : 'Wanita');
          await expect(page).toHaveURL(origin + '/register/');
          await expect(page.locator('#register-feedback')).toHaveText('Register Berhasil');
          const recordData = await page.evaluate(
            (key) => JSON.parse(localStorage.getItem(key)),
            accountKey,
          );
          expect(recordData.gender).toBe(viewport === 'mobile' ? 'Pria' : 'Wanita');
          expect(recordData.email).toBe(user.email);
          await shot(page, entry, `register-success-${viewport}`);
          await login(page);
          await expect(page).toHaveURL(origin + '/beranda');
          await expect(page.locator('#demo-avatar')).toBeVisible();
          await expect(page.locator('#public-links')).toBeHidden();
          await expect(page.locator('.course-card')).toHaveCount(9);
          const before = await state(page);
          await shot(page, entry, `beranda-logged-in-${viewport}`);
          const catalog = await checkCatalog(page, entry, 'logged-in');
          await page.reload();
          await expect(page.locator('#demo-avatar')).toBeVisible();
          return {
            registerGender: recordData.gender,
            before,
            afterReload: await state(page),
            catalog,
          };
        },
      );
      await record(
        `invalid-register-${viewport}`,
        viewport,
        'fresh context',
        async (page, context, entry) => {
          await page.goto(origin + '/register');
          await page.locator('.account-primary').click();
          await expect(page.locator('#register-feedback')).toBeVisible();
          await expect(page).toHaveURL(origin + '/register/');
          const result = await state(page);
          expect(result.accountPresent).toBeFalsy();
          await shot(page, entry, `register-error-${viewport}`);
          return result;
        },
      );
      await record(
        `mismatch-login-${viewport}`,
        viewport,
        'fresh context; account created by Register form',
        async (page, context, entry) => {
          await register(page);
          await login(page, user.email, 'wrong-example');
          await expect(page.locator('#login-feedback')).toBeVisible();
          await expect(page).toHaveURL(origin + '/login/');
          const failed = await state(page);
          expect(failed.markerPresent).toBeFalsy();
          await shot(page, entry, `login-error-${viewport}`);
          await home(page);
          await expect(page.locator('#demo-avatar')).toBeHidden();
          return { failed, header: await state(page) };
        },
      );
    }
    await record('missing-account-login', 'desktop', 'fresh context', async (page) => {
      await login(page);
      await expect(page.locator('#login-feedback')).toBeVisible();
      expect((await state(page)).markerPresent).toBeFalsy();
      return await state(page);
    });
    await record(
      'corrupt-account-login',
      'desktop',
      'fresh context; corrupt record injected for negative case',
      async (page) => {
        await page.goto(origin + '/login');
        await page.evaluate((key) => localStorage.setItem(key, '{'), accountKey);
        await login(page);
        await expect(page.locator('#login-feedback')).toBeVisible();
        expect((await state(page)).markerPresent).toBeFalsy();
        return {
          pathname: new URL(page.url()).pathname,
          feedback: await page.locator('#login-feedback').innerText(),
        };
      },
    );
    await record(
      'denied-register-write',
      'desktop',
      'fresh context; setItem denied',
      async (page) => {
        await page.addInitScript(() => {
          Storage.prototype.setItem = () => {
            throw new DOMException('denied', 'SecurityError');
          };
        });
        await register(page);
        await expect(page.locator('#register-feedback')).toContainText('belum tersimpan');
        expect((await state(page)).accountPresent).toBeFalsy();
        return {
          pathname: new URL(page.url()).pathname,
          feedback: await page.locator('#register-feedback').innerText(),
          accountPresent: false,
        };
      },
    );
    await record(
      'denied-login-read',
      'desktop',
      'fresh context; real Register, then getItem denied',
      async (page) => {
        await register(page);
        await page.goto(origin + '/login');
        await page.evaluate(() => {
          Storage.prototype.getItem = () => {
            throw new DOMException('denied', 'SecurityError');
          };
        });
        await page.locator('[name="email"]').fill(user.email);
        await page.locator('[name="password"]').fill(user.password);
        await page.locator('.account-primary').click();
        await expect(page.locator('#login-feedback')).toBeVisible();
        await page.goto(origin + '/beranda');
        await expect(page.locator('#demo-avatar')).toBeHidden();
        return { header: 'public', loginFeedbackVisible: true };
      },
    );
    await record(
      'denied-login-write',
      'desktop',
      'fresh context; real Register, then setItem denied',
      async (page) => {
        await register(page);
        await page.goto(origin + '/login');
        await page.evaluate(() => {
          Storage.prototype.setItem = () => {
            throw new DOMException('denied', 'SecurityError');
          };
        });
        await page.locator('[name="email"]').fill(user.email);
        await page.locator('[name="password"]').fill(user.password);
        await page.locator('.account-primary').click();
        await expect(page.locator('#login-feedback')).toContainText('belum tersimpan');
        expect((await state(page)).markerPresent).toBeFalsy();
        await page.goto(origin + '/beranda');
        await expect(page.locator('#demo-avatar')).toBeHidden();
        return { header: 'public', loginFeedbackVisible: true, markerPresent: false };
      },
    );
    for (const kind of ['invalid-json', 'load-failed']) {
      await record(
        `catalog-${kind}`,
        'desktop',
        'fresh context; catalog response intercepted',
        async (page, context, entry) => {
          await context.route('**/data/course-catalog.json', (route) =>
            kind === 'invalid-json'
              ? route.fulfill({ status: 200, contentType: 'application/json', body: '{' })
              : route.abort(),
          );
          await page.goto(origin + '/beranda');
          await expect(page.locator('#catalog-status')).toHaveText(
            'Koleksi course tidak dapat dimuat.',
          );
          await expect(page.locator('.course-card')).toHaveCount(0);
          await shot(page, entry, `catalog-${kind}`);
          return { error: await page.locator('#catalog-status').innerText(), cardCount: 0 };
        },
      );
    }
    const profile = mkdtempSync(path.join(os.tmpdir(), 'm3-wp05-'));
    try {
      let persistent = await browser.browserType().launchPersistentContext(profile, {
        channel: 'chrome',
        headless: true,
        viewport: viewports.desktop,
      });
      let page = persistent.pages()[0] || (await persistent.newPage());
      await register(page);
      await login(page);
      await expect(page.locator('#demo-avatar')).toBeVisible();
      await persistent.close();
      persistent = await browser.browserType().launchPersistentContext(profile, {
        channel: 'chrome',
        headless: true,
        viewport: viewports.desktop,
      });
      page = persistent.pages()[0] || (await persistent.newPage());
      await home(page);
      await expect(page.locator('#demo-avatar')).toBeVisible();
      report.scenarios.push({
        scenarioId: 'browser-restart',
        viewport: 'desktop',
        storageSetup: 'dedicated persistent profile; Register-created account',
        result: 'pass',
        observations: { headerAfterRestart: await state(page) },
        screenshotPaths: [],
      });
      await persistent.close();
    } catch (error) {
      failures.push('browser-restart');
      report.scenarios.push({
        scenarioId: 'browser-restart',
        viewport: 'desktop',
        storageSetup: 'dedicated persistent profile',
        result: 'fail',
        error: String(error.message || error).slice(0, 1200),
        screenshotPaths: [],
      });
    } finally {
      rmSync(profile, { recursive: true, force: true });
    }
  } finally {
    report.result = failures.length ? 'fail' : 'pass';
    report.failedScenarioIds = failures;
    writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  expect(failures, `Failed scenarios: ${failures.join(', ')}`).toEqual([]);
});
