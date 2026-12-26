import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createAppServer } from '../server/app.mjs';

const output = process.env.M7_WP23_OUTPUT || 'test-results/m7-wp23';
const baseline = process.env.M7_WP23_BASELINE;
const originalCss = process.env.M7_WP23_ORIGINAL_CSS;
const captureOriginalImages = process.env.M7_WP23_CAPTURE_ORIGINAL_IMAGES === '1';
const sourceCommit =
  process.env.M7_WP23_SOURCE_COMMIT ||
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const { server, origin } = await createAppServer({
  clientId: 'controlled-client.example.test',
  verifyCredential: async () => null,
}).listen({ port: 0 });
const browser = await chromium.launch();
const observations = [];
const properties = [
  'color',
  'backgroundColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'outlineColor',
  'boxShadow',
];
const scenarios = [
  ['/beranda', 'public', 390],
  ['/beranda', 'demo', 390],
  ['/beranda', 'public', 1440],
  ['/beranda', 'demo', 1440],
  ['/login/', 'public', 390],
  ['/login/', 'public', 1440],
  ['/register/', 'public', 390],
  ['/register/', 'public', 1440],
  ['/does-not-exist', 'public', 390],
  ['/does-not-exist', 'demo', 1440],
];

await mkdir(output, { recursive: true });
try {
  for (const [route, accountState, width] of scenarios) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    if (accountState === 'demo')
      await context.addInitScript(() => {
        localStorage.setItem(
          'videobelajar.demoAccount.v1',
          JSON.stringify({
            version: 1,
            name: 'Demo',
            email: 'demo@example.test',
            gender: 'Wanita',
            phone: '81234567890',
            password: 'sample-password',
          }),
        );
        localStorage.setItem(
          'videobelajar.demoLoggedIn.v1',
          JSON.stringify({
            version: 1,
            email: 'demo@example.test',
          }),
        );
      });
    const page = await context.newPage();
    if (originalCss) {
      for (const file of ['styles.css', 'beranda/beranda.css'])
        await page.route(`**/${file}`, async (route) =>
          route.fulfill({
            contentType: 'text/css',
            body: await readFile(join(originalCss, file)),
          }),
        );
    }
    const violations = [];
    const stylesheets = [];
    await page.exposeFunction('recordM7Csp', (item) => violations.push(item));
    await page.addInitScript(() =>
      globalThis.document.addEventListener('securitypolicyviolation', (event) => {
        globalThis.recordM7Csp({ directive: event.effectiveDirective, blocked: event.blockedURI });
      }),
    );
    page.on('response', (response) => {
      if (response.url().endsWith('.css'))
        stylesheets.push({ url: new URL(response.url()).pathname, status: response.status() });
    });
    try {
      const response = await page.goto(origin + route);
      await page.locator('.site-header').waitFor();
      if (route === '/beranda') await page.locator('.course-card').first().waitFor();
      if (route === '/login/' || route === '/register/') {
        const feedback = page.locator(
          route === '/login/' ? '#login-feedback' : '#register-feedback',
        );
        await feedback.evaluate((node) => {
          node.hidden = false;
          node.dataset.state = 'error';
        });
        await page
          .locator('.form-field input')
          .first()
          .evaluate((node) => node.setAttribute('aria-invalid', 'true'));
      }
      const id = `${route === '/beranda' ? 'beranda' : route === '/login/' ? 'login' : route === '/register/' ? 'register' : 'error'}-${accountState}-${width}`;
      const capture = async (state) => {
        const colors = await page.evaluate((props) => {
          const result = {};
          for (const node of globalThis.document.querySelectorAll('body *')) {
            if (node.closest('iframe')) continue;
            const key = (() => {
              const parts = [];
              for (
                let item = node;
                item && item !== globalThis.document.body;
                item = item.parentElement
              )
                parts.unshift(
                  `${item.tagName.toLowerCase()}:nth-child(${[...item.parentElement.children].indexOf(item) + 1})`,
                );
              return parts.join('>');
            })();
            const style = globalThis.getComputedStyle(node);
            if (style.display === 'none') continue;
            result[key] = Object.fromEntries(props.map((prop) => [prop, style[prop]]));
          }
          return result;
        }, properties);
        observations.push({ id, state, sourceCommit, colors });
        const visualSample =
          state === 'default' ||
          (route === '/beranda' &&
            accountState === 'public' &&
            width === 1440 &&
            ['card-hover', 'card-focus'].includes(state)) ||
          (route === '/login/' &&
            width === 390 &&
            ['hover', 'focus', 'secondary-hover', 'field-focus', 'success', 'loading'].includes(
              state,
            ));
        if (visualSample && (!originalCss || captureOriginalImages))
          await page.screenshot({ path: join(output, `${id}-${state}.png`), fullPage: true });
      };
      await capture('default');
      const hover =
        route === '/beranda'
          ? '.hero-action'
          : route === '/login/' || route === '/register/'
            ? '.account-primary'
            : '.error-action';
      if (await page.locator(hover).count()) {
        await page.locator(hover).first().hover();
        await capture('hover');
        await page.locator(hover).first().focus();
        await capture('focus');
      }
      if (route === '/beranda') {
        await page.locator('.course-card').first().hover();
        await capture('card-hover');
        await page.locator('.course-card').first().focus();
        await capture('card-focus');
      }
      if (route === '/login/' || route === '/register/') {
        await page.locator('.account-form .account-secondary').hover();
        await capture('secondary-hover');
        await page.locator('.form-field input').first().focus();
        await capture('field-focus');
        await page.mouse.move(0, 0);
        for (const state of ['success', 'loading']) {
          await page
            .locator(route === '/login/' ? '#login-feedback' : '#register-feedback')
            .evaluate((node, value) => {
              node.dataset.state = value;
            }, state);
          await capture(state);
        }
      }
      const links = await page
        .locator('head link[rel="stylesheet"]')
        .evaluateAll((nodes) => nodes.map((node) => new URL(node.href).pathname));
      observations.push({
        id,
        sourceCommit,
        cssSource: originalCss
          ? 'original committed CSS served at same-origin URLs'
          : 'current server CSS',
        route,
        accountState,
        width,
        status: response.status(),
        browser: `Chromium ${browser.version()}`,
        policy: response.headers()['content-security-policy'],
        links,
        stylesheets,
        violations,
      });
      if (
        !observations.at(-1).policy ||
        violations.length ||
        stylesheets.some((item) => item.status !== 200)
      )
        throw new Error(`${id}: CSP or stylesheet failure`);
      if (links[0] !== '/styles.css' || links[1] !== '/beranda/beranda.css')
        throw new Error(`${id}: stylesheet order changed`);
    } finally {
      await context.close();
    }
  }
  if (baseline) {
    const previous = JSON.parse(await readFile(baseline, 'utf8'));
    for (const current of observations.filter((item) => item.colors)) {
      const prior = previous.find((item) => item.id === current.id && item.state === current.state);
      if (!prior || JSON.stringify(prior.colors) !== JSON.stringify(current.colors))
        throw new Error(`${current.id}/${current.state}: computed colors differ from baseline`);
    }
  }
} finally {
  await writeFile(join(output, 'observations.json'), `${JSON.stringify(observations, null, 2)}\n`);
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
