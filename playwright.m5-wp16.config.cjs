const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'm5-wp16.spec.cjs',
  timeout: 120000,
  workers: 1,
  reporter: [['list']],
  use: { browserName: 'chromium', channel: 'chrome', headless: true },
});
