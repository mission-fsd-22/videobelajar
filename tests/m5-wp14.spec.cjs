const { test, expect } = require('@playwright/test');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const newsletterKey = 'videobelajar.newsletterEmails.v1';
const accountKey = 'videobelajar.demoAccount.v1';
const markerKey = 'videobelajar.demoLoggedIn.v1';
const success = 'Selamat, Newsletter sudah berhasil dikirimkan, silahkan cek email ya.';
const duplicate = 'Email kamu sudah terdaftar untuk menerima Newsletter dari kami.';
const demo = {
  version: 1,
  name: 'Demo',
  email: 'demo@example.test',
  gender: 'Wanita',
  phone: '81234567890',
  password: 'sample-password',
};

test('WP-14 browser route and storage contract', async ({ browser }) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
  }).listen({ port: 0 });
  const output = path.resolve(process.env.M5_WP14_OUTPUT || 'test-results/m5-wp14');
  mkdirSync(output, { recursive: true });
  const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const observations = [];
  const headerControl = (page, accountState, viewport) =>
    page.locator(
      accountState === 'demo'
        ? '#demo-avatar'
        : viewport.width < 768
          ? '.menu-toggle'
          : '#public-links',
    );

  async function scenario(id, accountState, viewport, submitMethod, run) {
    const context = await browser.newContext({ viewport });
    const requests = [];
    context.on('request', (request) => {
      if (/^https?:/.test(request.url()))
        requests.push({ method: request.method(), url: request.url() });
    });
    if (accountState === 'demo') {
      await context.addInitScript(
        ([account, marker, record]) => {
          localStorage.setItem(account, JSON.stringify(record));
          localStorage.setItem(marker, JSON.stringify({ version: 1, email: record.email }));
        },
        [accountKey, markerKey, demo],
      );
    }
    const page = await context.newPage();
    const alerts = [];
    page.on('dialog', async (dialog) => {
      alerts.push(dialog.message());
      await dialog.accept();
    });
    try {
      await page.goto(origin + '/beranda');
      await expect(headerControl(page, accountState, viewport)).toBeVisible();
      await expect(page.locator('.course-card')).toHaveCount(9);
      const storageBefore = await page.evaluate((key) => localStorage.getItem(key), newsletterKey);
      const requestsBeforeSubmit = requests.length;
      const result = await run(page, alerts);
      const submitRequests = requests.slice(requestsBeforeSubmit);
      expect(submitRequests.filter(({ method }) => method !== 'GET')).toEqual([]);
      expect(submitRequests.filter(({ url }) => !url.startsWith(origin))).toEqual([]);
      expect(
        submitRequests.filter(({ url }) => {
          const pathname = new URL(url).pathname;
          return pathname.startsWith('/api/') && pathname !== '/api/session';
        }),
      ).toEqual([]);
      const storageAfter = await page.evaluate((key) => localStorage.getItem(key), newsletterKey);
      const demoStorage = await page.evaluate(
        ([account, marker]) => ({
          account: localStorage.getItem(account),
          marker: localStorage.getItem(marker),
        }),
        [accountKey, markerKey],
      );
      expect(demoStorage.account).toBe(accountState === 'demo' ? JSON.stringify(demo) : null);
      expect(demoStorage.marker).toBe(
        accountState === 'demo' ? JSON.stringify({ version: 1, email: demo.email }) : null,
      );
      const screenshot = `${id}.png`;
      await page.screenshot({ path: path.join(output, screenshot), fullPage: true });
      observations.push({
        scenarioId: id,
        codeCommit,
        origin,
        browser: `Chrome ${browser.version()}`,
        route: new URL(page.url()).pathname,
        accountState,
        viewport,
        submitMethod,
        alertText: alerts,
        storageObservation: { before: storageBefore, after: storageAfter, ...result },
        requestObservation: submitRequests,
        feedback: await page.locator('#newsletter-feedback').textContent(),
        evidencePaths: [screenshot, ...(result.extraEvidencePaths || [])],
      });
    } finally {
      await context.close();
    }
  }

  async function submit(page, method, email) {
    const input = page.locator('#newsletter-email');
    await input.fill(email);
    if (method === 'Enter') {
      await input.focus();
      await expect(input).toBeFocused();
      await input.press('Enter');
    } else {
      await page.getByRole('button', { name: 'Subscribe' }).click();
    }
  }

  try {
    for (const accountState of ['public', 'demo']) {
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        for (const method of ['Subscribe', 'Enter']) {
          const id = `${accountState}-${viewport.width}-${method.toLowerCase()}`;
          await scenario(id, accountState, viewport, method, async (page, alerts) => {
            expect(
              await page.evaluate((key) => localStorage.getItem(key), newsletterKey),
            ).toBeNull();
            await submit(page, method, `${id}@example.test`);
            expect(alerts).toEqual([]);
            await expect(page.locator('#newsletter-feedback')).toHaveText(success);
            const first = await page.evaluate(
              (key) => JSON.parse(localStorage.getItem(key)),
              newsletterKey,
            );
            expect(first).toEqual([`${id}@example.test`]);
            const successScreenshot = `${id}-success.png`;
            await page.screenshot({ path: path.join(output, successScreenshot), fullPage: true });
            await page.reload();
            await expect(headerControl(page, accountState, viewport)).toBeVisible();
            await expect(page.locator('.course-card')).toHaveCount(9);
            const reloaded = await page.evaluate(
              (key) => JSON.parse(localStorage.getItem(key)),
              newsletterKey,
            );
            expect(reloaded).toEqual(first);
            await submit(page, method, `${id.toUpperCase()}@EXAMPLE.TEST`);
            expect(alerts).toEqual([]);
            await expect(page.locator('#newsletter-feedback')).toHaveText(duplicate);
            expect(
              await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), newsletterKey),
            ).toEqual(first);
            return {
              first,
              reloaded,
              retryUnchanged: true,
              extraEvidencePaths: [successScreenshot],
            };
          });
        }
      }
    }
    await scenario(
      'invalid-public',
      'public',
      { width: 1440, height: 900 },
      'Subscribe',
      async (page, alerts) => {
        await submit(page, 'Subscribe', 'invalid-email');
        expect(alerts).toEqual([]);
        await expect(page.locator('#newsletter-feedback')).toContainText(
          'Masukkan alamat email yang valid.',
        );
        expect(await page.evaluate((key) => localStorage.getItem(key), newsletterKey)).toBeNull();
        return { invalidNoWrite: true };
      },
    );
    for (const [id, email] of [
      ['invalid-domain-label', 'a@b..c'],
      ['invalid-angle-brackets', '<x>@foo.com'],
    ]) {
      await scenario(
        id,
        'public',
        { width: 1440, height: 900 },
        'Subscribe',
        async (page, alerts) => {
          const input = page.locator('#newsletter-email');
          await submit(page, 'Subscribe', email);
          expect(await input.evaluate((element) => element.checkValidity())).toBe(false);
          expect(alerts).toEqual([]);
          await expect(page.locator('#newsletter-feedback')).toContainText(
            'Masukkan alamat email yang valid.',
          );
          expect(await page.evaluate((key) => localStorage.getItem(key), newsletterKey)).toBeNull();
          return { attemptedEmail: email, invalidNoWrite: true };
        },
      );
    }
    await scenario(
      'malformed-demo',
      'demo',
      { width: 390, height: 844 },
      'Enter',
      async (page, alerts) => {
        await page.evaluate((key) => localStorage.setItem(key, '{'), newsletterKey);
        await submit(page, 'Enter', 'malformed@example.test');
        expect(alerts).toEqual([]);
        await expect(page.locator('#newsletter-feedback')).toContainText(
          'Newsletter gagal disimpan.',
        );
        expect(await page.evaluate((key) => localStorage.getItem(key), newsletterKey)).toBe('{');
        const errorScreenshot = 'malformed-demo-error.png';
        await page.screenshot({ path: path.join(output, errorScreenshot), fullPage: true });
        await page.reload();
        expect(await page.evaluate((key) => localStorage.getItem(key), newsletterKey)).toBe('{');
        return { malformedUnchanged: true, extraEvidencePaths: [errorScreenshot] };
      },
    );
    await scenario(
      'storage-failure-public',
      'public',
      { width: 390, height: 844 },
      'Enter',
      async (page, alerts) => {
        await page.evaluate((key) => {
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = function (name, value) {
            if (name === key) throw new DOMException('Storage unavailable', 'QuotaExceededError');
            return original.call(this, name, value);
          };
        }, newsletterKey);
        await submit(page, 'Enter', 'unavailable@example.test');
        expect(alerts).toEqual([]);
        await expect(page.locator('#newsletter-feedback')).toContainText(
          'Newsletter gagal disimpan.',
        );
        expect(await page.evaluate((key) => localStorage.getItem(key), newsletterKey)).toBeNull();
        return { failedWriteNoEntry: true };
      },
    );
    writeFileSync(
      path.join(output, 'observations.json'),
      JSON.stringify(observations, null, 2) + '\n',
    );
  } finally {
    server.close();
  }
});
