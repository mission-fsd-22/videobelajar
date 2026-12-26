const { test, expect } = require('@playwright/test');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const output = path.resolve(process.env.M6_WP10_OUTPUT || 'test-results/m6-wp10-browser');
const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const viewports = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

test('server CSP allows current public, demo and account documents in Firefox', async ({
  browser,
}) => {
  const { createAppServer } = await import('../server/app.mjs');
  const { documentCsp } = await import('../server/csp.mjs');
  const { server, origin } = await createAppServer({
    clientId: 'controlled-client.example.test',
    verifyCredential: async () => null,
  }).listen({ port: 0 });
  const observations = [];
  mkdirSync(output, { recursive: true });
  try {
    for (const viewport of viewports) {
      for (const [route, accountState] of [
        ['/beranda', 'public'],
        ['/beranda', 'demo'],
        ['/login/', 'public'],
        ['/register/', 'public'],
      ]) {
        const context = await browser.newContext({ viewport });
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
              JSON.stringify({ version: 1, email: 'demo@example.test' }),
            );
          });
        const page = await context.newPage();
        const violations = [];
        const failedRequests = [];
        const resources = [];
        const consoleFindings = [];
        await page.exposeFunction('recordCspViolation', ({ directive, blocked }) => {
          violations.push({ directive, blocked });
        });
        await page.addInitScript(() =>
          globalThis.document.addEventListener('securitypolicyviolation', (event) => {
            let blocked = event.blockedURI;
            try {
              blocked = new URL(blocked).origin;
            } catch {
              // Firefox reports inline and data URLs as scheme labels.
            }
            globalThis.recordCspViolation({ directive: event.effectiveDirective, blocked });
          }),
        );
        page.on('requestfailed', (request) => {
          const url = new URL(request.url());
          failedRequests.push({
            resource: url.origin + url.pathname,
            reason: request.failure()?.errorText,
          });
        });
        page.on('response', (response) => {
          const url = new URL(response.url());
          resources.push({ resource: url.origin + url.pathname, status: response.status() });
        });
        page.on('console', (message) => {
          if (message.type() !== 'error') return;
          const value = message.text();
          if (value.includes('Content-Security-Policy'))
            consoleFindings.push({
              kind: 'csp',
              suggestedHashes: [...new Set(value.match(/sha256-[A-Za-z0-9+/=]+/g) || [])],
            });
          else if (value.includes('[GSI_LOGGER]'))
            consoleFindings.push({ kind: 'gis-controlled-client' });
        });
        try {
          const response = await page.goto(origin + route);
          await expect(page.locator('.site-header')).toBeVisible();
          if (route === '/beranda')
            await expect(page.locator('.course-card').first()).toBeVisible();
          else await expect(page.locator('#google-control iframe')).toBeAttached();
          await page.waitForTimeout(1000);
          const observation = {
            codeCommit,
            headerSource: 'server',
            origin,
            browser: `Firefox ${browser.version()}`,
            viewport,
            route,
            accountState,
            scenarioId: `${route === '/beranda' ? 'beranda' : route.slice(1, -1)}-${accountState}-${viewport.width}`,
            result: 'pass',
            status: response.status(),
            policy: response.headers()['content-security-policy'],
            violations,
            failedRequests,
            resources,
            consoleFindings,
            gisAuthAssessed: false,
          };
          observations.push(observation);
          expect(observation.policy).toBe(documentCsp);
          expect(violations).toEqual([]);
          expect(failedRequests.filter((item) => item.resource.startsWith(origin))).toEqual([]);
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    writeFileSync(
      path.join(output, 'observations.json'),
      `${JSON.stringify(observations, null, 2)}\n`,
    );
    await new Promise((resolve) => server.close(resolve));
  }
});
