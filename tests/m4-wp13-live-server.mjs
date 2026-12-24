import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(process.env.M4_WP13_LIVE_OUTPUT || 'test-results/m4-wp13-live');
const eventPath = path.join(output, 'real-google-events.jsonl');
const port = Number(process.env.APP_PORT || 3000);
const origin = `http://127.0.0.1:${port}`;
const codeCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
}).trim();

mkdirSync(output, { recursive: true });
writeFileSync(
  path.join(output, 'run.json'),
  `${JSON.stringify(
    {
      ticket: 'M4-WP13',
      codeCommit,
      origin,
      nodeVersion: process.version,
      browser: 'Firefox, version identified from API request User-Agent',
      fields: ['timestamp', 'method', 'path', 'status', 'browserVersion'],
      privacy: 'No screenshots, request bodies, cookies, tokens, or account fields are recorded.',
    },
    null,
    2,
  )}\n`,
);
writeFileSync(eventPath, '');

const createServer = http.createServer;
http.createServer = (...args) => {
  const server = createServer(...args);
  server.prependListener('request', (request, response) => {
    const url = new URL(request.url || '/', origin);
    if (!url.pathname.startsWith('/api/')) return;
    const browserVersion = request.headers['user-agent']?.match(/Firefox\/([\d.]+)/)?.[1] || null;
    const timestamp = new Date().toISOString();
    response.once('finish', () => {
      appendFileSync(
        eventPath,
        `${JSON.stringify({
          timestamp,
          method: request.method,
          path: url.pathname,
          status: response.statusCode,
          browserVersion,
        })}\n`,
      );
    });
  });
  return server;
};
syncBuiltinESMExports();

console.log(`WP-13 safe observer ready for ${origin}`);
console.log(`Sanitized API events: ${eventPath}`);
console.log('Open this origin in regular Firefox and complete Login and Register flows.');
console.log('Press Ctrl+C after both Logout actions. No screenshots or account data are saved.');

await import('../server/start.mjs');
