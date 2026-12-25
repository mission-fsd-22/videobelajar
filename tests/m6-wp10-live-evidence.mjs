import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createAppServer } from '../server/app.mjs';
import { documentCsp } from '../server/csp.mjs';
import { OAuth2Client } from 'google-auth-library';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(process.env.M6_WP10_LIVE_OUTPUT || 'test-results/m6-wp10-cfc-live');
const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
}).trim();
if (
  execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {
    cwd: root,
    encoding: 'utf8',
  }).trim()
)
  throw new Error('Commit the recorder before live evidence capture');
const clientId = process.env.GOOGLE_WEB_CLIENT_ID;
if (!/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId || ''))
  throw new Error('A registered GOOGLE_WEB_CLIENT_ID is required');

const terminal = createInterface({ input: process.stdin, output: process.stdout });
const google = new OAuth2Client(clientId);
const app = createAppServer({
  clientId,
  async verifyCredential(credential, audience) {
    const ticket = await google.verifyIdToken({ idToken: credential, audience });
    const sub = ticket.getPayload()?.sub;
    if (!sub) throw new Error('Missing subject');
    return { sub };
  },
});

const safeResource = (raw) => {
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`;
  } catch {
    return raw === 'inline' || raw === 'eval' ? raw : 'redacted';
  }
};
const safeConsole = (message) => {
  const value = message.text();
  if (/Content-Security-Policy|violat(?:es|ion)/i.test(value)) return 'csp';
  if (/\[GSI_LOGGER\]/.test(value)) return 'gis-logger';
  if (/Cross-Origin-Opener-Policy|COOP/i.test(value)) return 'coop';
  if (/403|forbidden/i.test(value)) return 'provider-403';
  return 'other-error';
};
const session = async (context, origin) => {
  const response = await context.request.get(`${origin}/api/session`);
  return response.status() === 200 && (await response.json()).authenticated === true;
};

async function capture(browser, origin, id, route, viewport, kind) {
  const context = await browser.newContext({ viewport });
  const record = {
    scenarioId: id,
    codeCommit,
    origin,
    route,
    viewport,
    browserVersion: `Chrome ${browser.version()}`,
    headerSource: 'server',
    policy: null,
    status: null,
    googleControlHeight: null,
    violations: [],
    failedRequests: [],
    consoleFindings: [],
    providerHttpErrors: [],
    popupObserved: false,
    coopHeader: null,
    coopWarningObserved: false,
    apiEvents: [],
  };
  await context.exposeBinding('recordCspViolation', (source, details) => {
    record.violations.push({
      source: safeResource(source.frame.url()),
      directive: details.directive,
      blocked: safeResource(details.blocked),
    });
  });
  await context.addInitScript(() => {
    globalThis.document.addEventListener('securitypolicyviolation', (event) => {
      globalThis.recordCspViolation({
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
      });
    });
  });
  const watch = (page) => {
    page.on('requestfailed', (request) => {
      record.failedRequests.push({
        resource: safeResource(request.url()),
        reason: request.failure()?.errorText || 'unknown',
      });
    });
    page.on('console', (message) => {
      if (message.type() !== 'error' && message.type() !== 'warning') return;
      const finding = safeConsole(message);
      record.consoleFindings.push({ source: safeResource(page.url()), kind: finding });
      if (finding === 'coop') record.coopWarningObserved = true;
    });
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.origin === origin && url.pathname.startsWith('/api/'))
        record.apiEvents.push({
          method: response.request().method(),
          path: url.pathname,
          status: response.status(),
        });
      if (url.origin === 'https://accounts.google.com' && response.status() >= 400)
        record.providerHttpErrors.push({
          resource: safeResource(response.url()),
          status: response.status(),
        });
    });
  };
  const page = await context.newPage();
  watch(page);
  context.on('page', (popup) => {
    record.popupObserved = true;
    watch(popup);
  });
  try {
    const response = await page.goto(`${origin}${route}`);
    record.status = response.status();
    record.policy = response.headers()['content-security-policy'] || null;
    record.coopHeader = response.headers()['cross-origin-opener-policy'] || 'absent';
    record.publicBefore = !(await session(context, origin));
    await page.locator('#google-control iframe').waitFor({ state: 'attached', timeout: 15000 });
    record.googleControlHeight = await page
      .locator('#google-control')
      .evaluate((element) => Math.round(element.getBoundingClientRect().height));
    await terminal.question(
      `In the visible Chrome window, complete ${kind} on ${route}. Press Enter when the provider interaction has finished.`,
    );
    if (kind === 'success') {
      record.sessionAfterGoogle = await session(context, origin);
      await page.goto(`${origin}/beranda`);
      record.avatarAfterReload = await page.locator('#demo-avatar').isVisible();
      if (record.avatarAfterReload) {
        await page.locator('#demo-avatar').click();
        await page.locator('#logout-button').click();
        await page.waitForTimeout(800);
      }
      await page.reload();
      record.sessionAfterLogout = await session(context, origin);
      record.publicAfterLogout = !(await page.locator('#demo-avatar').isVisible());
    } else {
      record.providerFailureObserved =
        (
          await terminal.question(
            'Did Google reject the sign-in attempt (not merely cancel)? [y/N] ',
          )
        )
          .trim()
          .toLowerCase() === 'y';
      await page.goto(`${origin}/beranda`);
      await page.reload();
      record.sessionAfterFailure = await session(context, origin);
      record.publicAfterReload = !(await page.locator('#demo-avatar').isVisible());
    }
    record.policyMatchesServer = record.policy === documentCsp;
    record.googlePostSucceeded = record.apiEvents.some(
      (event) =>
        event.method === 'POST' && event.path === '/api/auth/google' && event.status === 200,
    );
    record.logoutSucceeded = record.apiEvents.some(
      (event) => event.method === 'POST' && event.path === '/api/logout' && event.status === 200,
    );
    record.result =
      kind === 'success'
        ? record.policyMatchesServer &&
          record.publicBefore &&
          record.googleControlHeight <= 100 &&
          record.googlePostSucceeded &&
          record.sessionAfterGoogle &&
          record.avatarAfterReload &&
          record.logoutSucceeded &&
          !record.sessionAfterLogout &&
          record.publicAfterLogout
        : record.policyMatchesServer &&
          record.publicBefore &&
          record.googleControlHeight <= 100 &&
          record.providerFailureObserved &&
          !record.sessionAfterFailure &&
          record.publicAfterReload &&
          !record.googlePostSucceeded;
    return record;
  } finally {
    await context.close();
  }
}

let browser;
let server;
const records = [];
try {
  const listening = await app.listen({
    host: '127.0.0.1',
    port: Number(process.env.APP_PORT || 3000),
  });
  server = listening.server;
  const origin = listening.origin;
  browser = await chromium.connectOverCDP(process.env.M6_WP10_CDP_URL || 'http://127.0.0.1:9222');
  records.push(
    await capture(
      browser,
      origin,
      'real-google-login',
      '/login/',
      { width: 1440, height: 900 },
      'success',
    ),
  );
  records.push(
    await capture(
      browser,
      origin,
      'real-google-register',
      '/register/',
      { width: 390, height: 844 },
      'success',
    ),
  );
  records.push(
    await capture(
      browser,
      origin,
      'real-google-failure',
      '/login/',
      { width: 1440, height: 900 },
      'failure',
    ),
  );
} finally {
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'observations.json'), `${JSON.stringify(records, null, 2)}\n`);
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  terminal.close();
}
if (records.length !== 3 || records.some((record) => !record.result)) process.exitCode = 1;
