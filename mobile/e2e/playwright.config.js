// The app's browser build with sample data and no server: made with
// EXPO_PUBLIC_E2E=1 (`npx expo export -p web`), run by the iPhone Duo
// workflow of the public copy.
const { defineConfig } = require('@playwright/test');
const PORT = Number(process.env.PORT || 8198);
module.exports = defineConfig({
  testDir: __dirname,
  outputDir: __dirname + '/results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 2,
  reporter: [['list']],
  webServer: { command: 'node ' + __dirname + '/serve.js', url: `http://127.0.0.1:${PORT}/`, env: { PORT: String(PORT) } },
  use: { browserName: 'chromium', baseURL: `http://127.0.0.1:${PORT}`, hasTouch: true, deviceScaleFactor: 2, screenshot: 'only-on-failure' },
});
