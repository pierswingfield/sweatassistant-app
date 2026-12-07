const { resolve } = require('node:path');
const { defineConfig } = require('@playwright/test');

const root = resolve(__dirname, '../..');
const serverUrl = 'http://127.0.0.1:4370';
const clientUrl = 'http://127.0.0.1:4371';

module.exports = defineConfig({
  testDir: __dirname,
  outputDir: resolve(root, 'test-results/smoke'),
  reporter: 'list',
  workers: 1,
  use: {
    baseURL: clientUrl,
    browserName: 'chromium',
    viewport: { width: 1280, height: 900 },
    timezoneId: 'Europe/London',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'env -i PATH="$PATH" node tests/smoke/mock-server.cjs',
      cwd: root,
      url: `${serverUrl}/api/config`,
    },
    {
      command: 'npm run dev --prefix client -- --host 127.0.0.1 --port 4371 --strictPort',
      cwd: root,
      env: { API_TARGET: serverUrl },
      url: clientUrl,
    },
  ],
});
