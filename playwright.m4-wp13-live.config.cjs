const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'm4-wp13-live.spec.cjs',
  timeout: 12 * 60 * 1000,
  workers: 1,
  reporter: [['list']],
  use: { browserName: 'chromium', channel: 'chrome', headless: false },
});
