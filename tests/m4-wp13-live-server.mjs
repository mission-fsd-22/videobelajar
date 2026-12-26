import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { createInterface } from 'node:readline/promises';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(process.env.M4_WP13_LIVE_OUTPUT || 'test-results/m4-wp13-live');
const flow = process.env.M4_WP13_FLOW || 'all';
if (!['all', 'cancel'].includes(flow)) throw new Error('M4_WP13_FLOW must be all or cancel');
const eventPath = path.join(output, 'real-google-events.jsonl');
const port = Number(process.env.APP_PORT || 3000);
const protocol = process.env.TLS_KEY_FILE && process.env.TLS_CERT_FILE ? 'https' : 'http';
const host = process.env.APP_HOST || '127.0.0.1';
const origin = `${protocol}://${host === '::1' ? '[::1]' : host}:${port}`;
const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
}).trim();
const changedTrackedFiles = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {
  cwd: root,
  encoding: 'utf8',
}).trim();
if (changedTrackedFiles)
  throw new Error('Commit tracked WP-13 changes before recording live evidence');

mkdirSync(output, { recursive: true });
const events = [];
const runs = [];
let activeScenario = null;
writeFileSync(eventPath, '');

const observe =
  (createServer) =>
  (...args) => {
    const server = createServer(...args);
    server.prependListener('request', (request, response) => {
      const url = new URL(request.url || '/', origin);
      if (!url.pathname.startsWith('/api/')) return;
      const browserVersion = request.headers['user-agent']?.match(/Firefox\/([\d.]+)/)?.[1] || null;
      const timestamp = new Date().toISOString();
      const scenarioId = activeScenario;
      response.once('finish', () => {
        const event = {
          timestamp,
          scenarioId,
          method: request.method,
          path: url.pathname,
          status: response.statusCode,
          browserVersion,
        };
        events.push(event);
        appendFileSync(eventPath, `${JSON.stringify(event)}\n`);
      });
    });
    return server;
  };
http.createServer = observe(http.createServer);
https.createServer = observe(https.createServer);
syncBuiltinESMExports();

await import('../server/start.mjs');

const terminal = createInterface({ input: process.stdin, output: process.stdout });
const yes = async (question) =>
  (await terminal.question(`${question} [y/N] `)).trim().toLowerCase() === 'y';
const observed = (scenarioId, method, route, status) =>
  events.some(
    (event) =>
      event.scenarioId === scenarioId &&
      event.method === method &&
      event.path === route &&
      event.status === status,
  );

async function signInFlow(entryRoute, viewport) {
  const scenarioId = `real-google-${entryRoute.slice(1, -1)}`;
  const run = { scenarioId, entryRoute, viewport, testKind: 'real-google' };
  runs.push(run);
  await terminal.question(
    `Open ${origin}${entryRoute} in a fresh regular Firefox session at ${viewport}. Press Enter before sign-in.`,
  );
  activeScenario = scenarioId;
  await terminal.question(
    'Use the official Google chooser, reload Beranda, then Logout and reload. Press Enter when done.',
  );
  activeScenario = null;
  run.officialGisObserved = await yes('Did the official Google control and chooser appear?');
  run.avatarAfterReload = await yes('Was the Google avatar visible after sign-in and reload?');
  run.publicAfterLogout = await yes('Was Beranda Public after Logout and reload?');
  run.registeredOriginConfirmed = await yes(
    'Is this exact origin authorized for the configured Web Client ID?',
  );
  const timeline = events.filter((event) => event.scenarioId === scenarioId);
  const googleIndex = timeline.findIndex(
    (event) => event.method === 'POST' && event.path === '/api/auth/google' && event.status === 200,
  );
  const sessionIndex = timeline.findIndex(
    (event, index) =>
      index > googleIndex &&
      event.method === 'GET' &&
      event.path === '/api/session' &&
      event.status === 200,
  );
  const logoutIndex = timeline.findIndex(
    (event, index) =>
      index > sessionIndex &&
      event.method === 'POST' &&
      event.path === '/api/logout' &&
      event.status === 200,
  );
  const publicSessionIndex = timeline.findIndex(
    (event, index) =>
      index > logoutIndex &&
      event.method === 'GET' &&
      event.path === '/api/session' &&
      event.status === 200,
  );
  run.requestOutcome = {
    google: googleIndex >= 0,
    sessionAfterGoogle: sessionIndex > googleIndex,
    logout: logoutIndex > sessionIndex,
    sessionAfterLogout: publicSessionIndex > logoutIndex,
  };
  run.browserVersion = timeline.find((event) => event.browserVersion)?.browserVersion || null;
  run.result =
    Object.values(run.requestOutcome).every(Boolean) &&
    run.officialGisObserved &&
    run.avatarAfterReload &&
    run.publicAfterLogout &&
    run.registeredOriginConfirmed &&
    run.browserVersion
      ? 'pass'
      : 'fail';
  console.log(`${scenarioId}: ${run.result}`);
}

async function cancelFlow() {
  const scenarioId = 'real-google-cancel';
  const run = { scenarioId, entryRoute: '/login/', testKind: 'real-google' };
  runs.push(run);
  await terminal.question(
    `Open ${origin}/login/ in a fresh Firefox private window. Confirm Public, then press Enter before opening Google.`,
  );
  run.publicBeforeCancel = await yes(
    'Was the page Public with no Google avatar before opening Google?',
  );
  activeScenario = scenarioId;
  await terminal.question(
    'Choose Other account, cancel without selecting an account, then reload. Press Enter when done.',
  );
  activeScenario = null;
  run.publicAfterCancel = await yes('Did the browser remain Public with no Google avatar?');
  run.requestOutcome = {
    noSuccessfulGooglePost: !observed(scenarioId, 'POST', '/api/auth/google', 200),
  };
  run.browserVersion =
    events.find((event) => event.scenarioId === scenarioId && event.browserVersion)
      ?.browserVersion || null;
  run.result =
    run.publicBeforeCancel &&
    run.publicAfterCancel &&
    run.requestOutcome.noSuccessfulGooglePost &&
    run.browserVersion
      ? 'pass'
      : 'fail';
  console.log(`${scenarioId}: ${run.result}`);
}

async function resourceInventory() {
  const hostnames = async (kind) => {
    const hosts = (await terminal.question(`Observed ${kind} hostnames, separated by spaces: `))
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (hosts.some((hostName) => !/^[a-z0-9.-]+$/i.test(hostName)))
      throw new Error('Resource inventory accepts hostnames only, without paths or query strings');
    return hosts;
  };
  const coopHeader = (
    await terminal.question(
      'Observed Cross-Origin-Opener-Policy header (absent, unsafe-none, same-origin, same-origin-allow-popups, other): ',
    )
  ).trim();
  if (
    !['absent', 'unsafe-none', 'same-origin', 'same-origin-allow-popups', 'other'].includes(
      coopHeader,
    )
  )
    throw new Error('Select one COOP header observation');
  return {
    scriptHosts: await hostnames('GIS script'),
    frameHosts: await hostnames('GIS frame'),
    connectHosts: await hostnames('GIS connect'),
    coopHeader,
    popupObserved: await yes('Did the Google flow open a popup?'),
    coopWarningObserved: await yes('Did Firefox report a COOP warning?'),
    consoleErrorObserved: await yes('Did Firefox report a GIS console error?'),
  };
}

console.log(`WP-13 observer ready at ${origin}`);
console.log(
  'Use a fresh Firefox profile for each scenario. No request bodies, cookies, tokens, or account fields are saved.',
);
let inventory = null;
try {
  if (flow === 'all') {
    await signInFlow('/login/', 'desktop 1440x900');
    await signInFlow('/register/', 'mobile 390x844');
  }
  await cancelFlow();
  if (flow === 'all') inventory = await resourceInventory();
} finally {
  activeScenario = null;
  const result =
    runs.length === (flow === 'all' ? 3 : 1) &&
    runs.every((run) => run.result === 'pass') &&
    (flow === 'cancel' || (inventory?.scriptHosts.length && inventory?.frameHosts.length))
      ? 'pass'
      : 'fail';
  writeFileSync(
    path.join(output, 'run.json'),
    `${JSON.stringify({ ticket: 'M4-WP13', flow, codeCommit, origin, nodeVersion: process.version, playwrightVersion: JSON.parse(execFileSync('node', ['-p', "JSON.stringify(require('@playwright/test/package.json').version)"], { cwd: root, encoding: 'utf8' })), googleLibraryVersion: JSON.parse(execFileSync('node', ['-p', "JSON.stringify(require('google-auth-library/package.json').version)"], { cwd: root, encoding: 'utf8' })), result, runs, resourceInventory: inventory, eventPath: 'real-google-events.jsonl' }, null, 2)}\n`,
  );
  terminal.close();
  console.log(`WP-13 live result: ${result}; evidence: ${output}`);
  process.exit(result === 'pass' ? 0 : 1);
}
