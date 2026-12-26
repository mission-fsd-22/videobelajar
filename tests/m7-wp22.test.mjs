/* global document, getComputedStyle, innerWidth, matchMedia */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createAppServer } from '../server/app.mjs';
import { documentCsp } from '../server/csp.mjs';

const output = process.env.M7_WP22_OUTPUT || 'test-results/m7-wp22';
const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const markerKey = 'videobelajar.demoLoggedIn.v1';
const accountKey = 'videobelajar.demoAccount.v1';
const observations = [];
mkdirSync(output, { recursive: true });
const { server, origin } = await createAppServer({
  clientId: 'controlled-client.example.test',
  verifyCredential: async () => ({ sub: 'controlled-subject' }),
  documentFault: ({ pathname }) => (pathname === '/server-error' ? 500 : undefined),
}).listen({ port: 0 });
const browser = await chromium.launch();
const browserVersion = browser.version();

async function open(route, state, width, { fail = false, hold } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const violations = [];
  await context.exposeBinding('recordPolicyViolation', (_, value) => violations.push(value));
  await context.addInitScript(
    ({ markerKey, accountKey, demo }) => {
      document.addEventListener('securitypolicyviolation', (event) =>
        globalThis.recordPolicyViolation({
          directive: event.effectiveDirective,
          blocked: event.blockedURI,
        }),
      );
      if (demo) {
        localStorage.setItem(
          accountKey,
          JSON.stringify({
            version: 1,
            name: 'Demo',
            email: 'demo@example.test',
            gender: 'Wanita',
            phone: '81234567890',
            password: 'demo-password',
          }),
        );
        localStorage.setItem(markerKey, JSON.stringify({ version: 1, email: 'demo@example.test' }));
      }
    },
    { markerKey, accountKey, demo: state === 'demo' },
  );
  if (state === 'google') {
    const issued = await context.request.post(origin + '/api/auth/google', {
      headers: { origin },
      data: { credential: 'valid' },
    });
    assert.equal(issued.status(), 200);
  }
  if (fail) await context.route('**/api/session', (route) => route.fulfill({ status: 503 }));
  if (hold)
    await context.route('**/api/session', async (route) => {
      await hold;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"authenticated":false}',
      });
    });
  const page = await context.newPage();
  const cspConsole = [];
  page.on('console', (message) => {
    if (/Content-Security-Policy|violat(?:es|ion)/i.test(message.text()))
      cspConsole.push(message.text());
  });
  const response = await page.goto(origin + route);
  assert.equal(
    response.status(),
    route === '/missing-page' ? 404 : route === '/server-error' ? 500 : 200,
  );
  assert.equal(response.headers()['content-security-policy'], documentCsp);
  if (!['/login/', '/register/'].includes(route) && !hold)
    await page.locator('#session-feedback').waitFor({ state: fail ? 'visible' : 'hidden' });
  return {
    context,
    page,
    violations,
    cspConsole,
    policy: response.headers()['content-security-policy'],
  };
}

async function snapshot(item, id, width, expected, screenshot = false) {
  const result = await item.page.evaluate(async () => {
    const { wideHeader } = await import('/header.js');
    const menu = document.querySelector('.menu-toggle');
    const links = document.querySelector('#public-links');
    const avatar = document.querySelector('#demo-avatar');
    const dropdown = document.querySelector('#account-dropdown');
    return {
      viewport: innerWidth,
      rootFontSize: getComputedStyle(document.documentElement).fontSize,
      legacy48rem: matchMedia('(min-width: 48rem)').matches,
      jsQuery: wideHeader.media,
      jsWide: wideHeader.matches,
      cssMobile: matchMedia('(max-width: 767px)').matches,
      cssWide: matchMedia('(min-width: 768px)').matches,
      headerHeight: getComputedStyle(document.querySelector('.header-inner')).height,
      menuDisplay: menu && getComputedStyle(menu).display,
      menuHidden: menu?.hidden,
      menuExpanded: menu?.getAttribute('aria-expanded'),
      menuLabel: menu?.getAttribute('aria-label'),
      linksHidden: links?.hidden,
      linksDisplay: links && getComputedStyle(links).display,
      avatarHidden: avatar?.hidden,
      avatarLabel: avatar?.getAttribute('aria-label'),
      avatarExpanded: avatar?.getAttribute('aria-expanded'),
      dropdownHidden: dropdown?.hidden,
      feedback:
        document.querySelector('#session-feedback')?.hidden === false
          ? document.querySelector('#session-feedback').textContent
          : null,
    };
  });
  assert.equal(result.viewport, width, id);
  assert.equal(result.jsQuery, '(min-width: 768px)', id);
  assert.equal(result.jsWide, width >= 768, id);
  assert.equal(result.cssWide, result.jsWide, id);
  assert.equal(result.cssMobile, !result.jsWide, id);
  assert.equal(result.headerHeight, width < 768 ? '72px' : '80px', id);
  if (expected === 'error') assert.match(result.feedback, /Status sesi tidak tersedia/);
  if (expected === 'resolving') assert.equal(result.feedback, 'Memeriksa sesi…');
  if (expected === 'brand-only') {
    assert.equal(result.menuDisplay, null, id);
    assert.equal(result.linksDisplay, null, id);
    assert.equal(result.avatarLabel, undefined, id);
  } else {
    assert.equal(result.menuDisplay, width < 768 && expected === 'public' ? 'grid' : 'none', id);
    assert.equal(result.menuHidden, expected !== 'public', id);
    assert.equal(result.linksHidden, expected !== 'public' || width < 768, id);
    assert.equal(result.avatarHidden, expected !== 'demo' && expected !== 'google', id);
    assert.equal(
      result.avatarLabel,
      expected === 'google' ? 'Buka menu akun Google' : 'Buka menu akun demo',
      id,
    );
    assert.equal(result.dropdownHidden, true, id);
    assert.equal(result.menuExpanded, 'false', id);
    assert.equal(result.menuLabel, 'Buka menu', id);
    assert.equal(result.avatarExpanded, 'false', id);
  }
  assert.deepEqual(item.violations, [], `${id} CSP violations`);
  assert.deepEqual(item.cspConsole, [], `${id} CSP console`);
  if (screenshot) {
    await item.page.locator('.site-header').screenshot({ path: `${output}/${id}.png` });
  }
  observations.push({
    id,
    expected,
    ...result,
    cspViolations: item.violations,
    cspConsole: item.cspConsole,
    screenshot: screenshot ? `${id}.png` : null,
  });
}

try {
  for (const [routeName, route] of Object.entries({
    beranda: '/beranda',
    login: '/login/',
    register: '/register/',
    missing: '/missing-page',
    error: '/server-error',
  })) {
    for (const state of ['public', 'demo', 'google']) {
      for (const width of [767, 768]) {
        const id = `${routeName}-${state}-${width}`;
        const item = await open(route, state, width);
        await snapshot(
          item,
          id,
          width,
          ['login', 'register'].includes(routeName) ? 'brand-only' : state,
          routeName === 'beranda',
        );
        await item.context.close();
      }
    }
  }
  for (const width of [360, 1280]) {
    for (const state of ['public', 'demo', 'google']) {
      const id = `beranda-${state}-${width}`;
      const item = await open('/beranda', state, width);
      await snapshot(item, id, width, state);
      await item.context.close();
    }
  }

  const publicMenu = await open('/beranda', 'public', 767);
  const menu = publicMenu.page.locator('.menu-toggle');
  await menu.focus();
  assert.equal(await menu.evaluate((element) => element === document.activeElement), true);
  await publicMenu.page.keyboard.press('Enter');
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  assert.equal(await menu.getAttribute('aria-label'), 'Tutup menu');
  assert.equal(await publicMenu.page.locator('#public-links').isVisible(), true);
  await menu.click();
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(await publicMenu.page.locator('#public-links').isVisible(), false);
  await publicMenu.page.setViewportSize({ width: 768, height: 900 });
  await publicMenu.page.waitForFunction(() => !document.querySelector('#public-links').hidden);
  await snapshot(publicMenu, 'beranda-public-resize-wide', 768, 'public');
  await publicMenu.page.setViewportSize({ width: 767, height: 900 });
  await publicMenu.page.waitForFunction(() => document.querySelector('#public-links').hidden);
  await snapshot(publicMenu, 'beranda-public-resize-mobile', 767, 'public');
  await publicMenu.context.close();

  for (const [routeName, route, state] of [
    ['beranda', '/beranda', 'demo'],
    ['missing', '/missing-page', 'google'],
  ]) {
    const item = await open(route, state, 767);
    const avatar = item.page.locator('#demo-avatar');
    await avatar.focus();
    assert.equal(await avatar.evaluate((element) => element === document.activeElement), true);
    await item.page.keyboard.press('Enter');
    assert.equal(await avatar.getAttribute('aria-expanded'), 'true');
    assert.equal(await item.page.locator('#account-dropdown').isVisible(), true);
    await item.page.keyboard.press('Escape');
    assert.equal(await avatar.getAttribute('aria-expanded'), 'false');
    assert.equal(await avatar.evaluate((element) => element === document.activeElement), true);
    await item.page.setViewportSize({ width: 768, height: 900 });
    await snapshot(item, `${routeName}-${state}-resize-wide`, 768, state);
    observations.push({
      id: `${routeName}-${state}-interaction`,
      keyboardOpen: true,
      escapeClosed: true,
      focusReturned: true,
    });
    await item.context.close();
  }

  const failed = await open('/beranda', 'public', 767, { fail: true });
  await snapshot(failed, 'beranda-session-error-767', 767, 'error');
  assert.match(
    await failed.page.locator('#session-feedback').textContent(),
    /Status sesi tidak tersedia/,
  );
  await failed.context.close();

  let releaseSession;
  const hold = new Promise((resolve) => {
    releaseSession = resolve;
  });
  const resolving = await open('/beranda', 'public', 767, { hold });
  await snapshot(resolving, 'beranda-resolving-767', 767, 'resolving');
  releaseSession();
  await resolving.page.locator('#session-feedback').waitFor({ state: 'hidden' });
  await snapshot(resolving, 'beranda-resolved-767', 767, 'public');
  await resolving.context.close();

  writeFileSync(
    `${output}/observations.json`,
    JSON.stringify(
      {
        codeCommit,
        browser: `Chromium ${browserVersion}`,
        node: process.version,
        origin: 'disposable local server',
        convention:
          'header JS min-width: 768px; header CSS max-width: 767px; shared styles min-width: 768px',
        scenarios: observations,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`M7-WP22: ${observations.length} observations; Chromium ${browserVersion}`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
