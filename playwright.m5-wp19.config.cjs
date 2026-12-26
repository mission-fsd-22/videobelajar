const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'm5-wp19.spec.cjs',
  timeout: 240000,
  workers: 1,
  reporter: [['list']],
  use: { browserName: 'chromium', channel: 'chrome', headless: true },
});
