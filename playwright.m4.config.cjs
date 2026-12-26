const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'm4-wp12.spec.cjs',
  timeout: 60000,
  workers: 1,
  reporter: [['list']],
  use: { browserName: 'chromium', channel: 'chrome', headless: true },
});
