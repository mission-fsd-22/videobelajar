const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'm6-wp09.spec.cjs',
  timeout: 180000,
  workers: 1,
  reporter: [['list']],
  use: { browserName: 'chromium', channel: 'chrome', headless: true },
});
