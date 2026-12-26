import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createAppServer } from '../server/app.mjs';

const accountKey = 'videobelajar.demoAccount.v1';
const markerKey = 'videobelajar.demoLoggedIn.v1';
const record = {
  version: 1,
  name: 'Demo Siswa',
  email: 'demo@example.test',
  gender: 'Wanita',
  phone: '81234567890',
  password: 'demo-password',
};
const observations = [];
const output = process.env.M7_WP20_OUTPUT || 'test-results/m7-wp20';
mkdirSync(output, { recursive: true });

const { server, origin } = await createAppServer({
  clientId: 'controlled-client.example.test',
  verifyCredential: async () => null,
}).listen({ port: 0 });
const browser = await chromium.launch();

async function pageFor(route, stored = null, denyWrites = false) {
  const context = await browser.newContext();
  await context.addInitScript(
    ({ accountKey, stored, denyWrites }) => {
      globalThis.google = {
        accounts: {
          id: {
            initialize() {},
            renderButton(container) {
              container.textContent = 'Google';
            },
          },
        },
      };
      if (stored !== null) localStorage.setItem(accountKey, stored);
      if (denyWrites) {
        Storage.prototype.setItem = () => {
          throw new DOMException('denied', 'QuotaExceededError');
        };
      }
    },
    { accountKey, stored, denyWrites },
  );
  const page = await context.newPage();
  await page.goto(origin + route);
  await page
    .locator(`${route.startsWith('/register') ? '#register' : '#login'}-form button[type=submit]`)
    .waitFor({ state: 'visible' });
  await page.waitForFunction(
    () => !globalThis.document.querySelector('form button[type=submit]').disabled,
  );
  return { context, page };
}

async function storage(page) {
  return page.evaluate(
    ([account, marker]) => ({
      account: localStorage.getItem(account),
      marker: localStorage.getItem(marker),
    }),
    [accountKey, markerKey],
  );
}

async function readAccount(page) {
  return page.evaluate(async () => (await import('/demo-state.js')).readAccount());
}

async function register(page, email) {
  await page.locator('#register-name').fill(record.name);
  await page.locator('#register-email').fill(email);
  await page.locator('#register-gender').selectOption(record.gender);
  await page.locator('#register-phone').fill(record.phone);
  await page.locator('#register-password').fill(record.password);
  await page.locator('#register-confirmation').fill(record.password);
  await page.locator('#register-form button[type=submit]').click();
  await page.waitForFunction(
    () => !!globalThis.document.querySelector('#register-feedback').textContent,
  );
}

async function login(page, email, password = record.password) {
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-form button[type=submit]').click();
}

try {
  for (const [label, email, valid, normalized] of [
    ['empty', '', false],
    ['spaces', '   ', false],
    ['missing-at', 'abc.example.test', false],
    ['missing-dot', 'abc@example', false],
    ['embedded-space', 'a b@example.test', false],
    ['edge-short', 'a@b.c', true, 'a@b.c'],
    ['edge-plus', 'a+b@c.d', true, 'a+b@c.d'],
    ['trimmed', '  demo@example.test  ', true, record.email],
  ]) {
    const { context, page } = await pageFor('/register/');
    try {
      assert.equal(await readAccount(page), null);
      await register(page, email);
      const feedback = await page.locator('#register-feedback').textContent();
      const invalid = await page.locator('#register-email').getAttribute('aria-invalid');
      const saved = await storage(page);
      assert.equal(feedback, valid ? 'Register Berhasil' : 'Masukkan e-mail yang valid.');
      assert.equal(invalid, valid ? null : 'true');
      assert.deepEqual(saved, {
        account: valid ? JSON.stringify({ ...record, email: normalized }) : null,
        marker: null,
      });
      observations.push({ scenario: `register-${label}`, feedback, invalid, saved });
    } finally {
      await context.close();
    }
  }

  {
    const { context, page } = await pageFor('/register/');
    try {
      await page.evaluate(() => {
        globalThis.accountWrites = 0;
        const original = globalThis.Storage.prototype.setItem;
        globalThis.Storage.prototype.setItem = function (key, value) {
          if (key === 'videobelajar.demoAccount.v1') globalThis.accountWrites += 1;
          return original.call(this, key, value);
        };
      });
      await register(page, record.email);
      assert.equal(await page.evaluate(() => globalThis.accountWrites), 1);
      await register(page, 'second@example.test');
      assert.equal(await page.evaluate(() => globalThis.accountWrites), 2);
      assert.equal((await readAccount(page)).email, 'second@example.test');
      observations.push({
        scenario: 'register-overwrite',
        accountWrites: 2,
        saved: await storage(page),
      });
    } finally {
      await context.close();
    }
  }

  for (const [label, stored, email, expectedFeedback, expectedMarker] of [
    [
      'no-record',
      null,
      record.email,
      'E-mail atau kata sandi tidak cocok, atau akun demo belum tersedia.',
      null,
    ],
    [
      'malformed',
      '{',
      record.email,
      'E-mail atau kata sandi tidak cocok, atau akun demo belum tersedia.',
      null,
    ],
    [
      'invalid-record-email',
      JSON.stringify({ ...record, email: 'bad-email' }),
      record.email,
      'E-mail atau kata sandi tidak cocok, atau akun demo belum tersedia.',
      null,
    ],
    ['invalid-input', JSON.stringify(record), 'bad-email', 'Masukkan e-mail yang valid.', null],
    ['empty-input', JSON.stringify(record), '', 'Masukkan e-mail yang valid.', null],
    [
      'old-record',
      JSON.stringify(record),
      `  ${record.email}  `,
      null,
      JSON.stringify({ version: 1, email: record.email }),
    ],
  ]) {
    const { context, page } = await pageFor('/login/', stored);
    try {
      assert.deepEqual(
        await readAccount(page),
        label === 'old-record' || label === 'invalid-input' || label === 'empty-input'
          ? record
          : null,
      );
      await login(page, email);
      if (expectedMarker) await page.waitForURL('**/beranda');
      else
        await page.waitForFunction(
          () => !!globalThis.document.querySelector('#login-feedback').textContent,
        );
      const feedback = expectedMarker ? null : await page.locator('#login-feedback').textContent();
      const invalid = expectedMarker
        ? null
        : await page.locator('#login-email').getAttribute('aria-invalid');
      const saved = await storage(page);
      assert.equal(feedback, expectedFeedback);
      assert.equal(invalid, label === 'invalid-input' || label === 'empty-input' ? 'true' : null);
      assert.equal(saved.account, stored);
      assert.equal(saved.marker, expectedMarker);
      const serverSession = await (await page.request.get(origin + '/api/session')).json();
      assert.deepEqual(serverSession, { authenticated: false });
      observations.push({ scenario: `login-${label}`, feedback, invalid, saved, serverSession });
    } finally {
      await context.close();
    }
  }

  for (const route of ['/register/', '/login/']) {
    const { context, page } = await pageFor(
      route,
      route === '/login/' ? JSON.stringify(record) : null,
      true,
    );
    try {
      if (route === '/login/') await login(page, record.email);
      else await register(page, record.email);
      if (route === '/login/')
        await page.waitForFunction(
          () => !!globalThis.document.querySelector('#login-feedback').textContent,
        );
      const feedback = await page
        .locator(route === '/login/' ? '#login-feedback' : '#register-feedback')
        .textContent();
      assert.equal(
        feedback,
        route === '/login/'
          ? 'Login belum tersimpan. Coba lagi saat penyimpanan browser tersedia.'
          : 'Pendaftaran belum tersimpan. Coba lagi saat penyimpanan browser tersedia.',
      );
      observations.push({ scenario: `storage-denied-${route}`, feedback });
    } finally {
      await context.close();
    }
  }

  writeFileSync(`${output}/observations.json`, JSON.stringify({ origin, observations }, null, 2));
  console.log(`WP20 browser scenarios passed: ${observations.length}`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
