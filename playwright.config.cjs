const { defineConfig } = require('@playwright/test');
const port = Number(process.env.M3_PORT || 4173);
module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'm3-evidence.spec.cjs',
  timeout: 360000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${port}`, browserName: 'chromium', channel: 'chrome', headless: true },
});
