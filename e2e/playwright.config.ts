import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env['E2E_PORT'] || 4311);

// The tests drive the development build of the demo (npm run build-e2e): it exposes Angular's `ng` debugging
// API, used to set the grid's options and read its state.
export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  // every test opens its own page: the tests of a file run side by side too
  fullyParallel: true,
  // the tests measure timing (auto-scroll, delayed drag start): one at a time on CI's smaller machines, where the
  // browsers and the halves of the suite are jobs of their own (see .github/workflows/test.yml)
  workers: process.env['CI'] ? 1 : '75%',
  retries: process.env['CI'] ? 1 : 0,
  timeout: 120_000,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    viewport: { width: 1400, height: 1300 },
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1400, height: 1300 },
        // the new headless mode, which shows scrollbars like a browser window: the tests measure them
        channel: 'chromium',
        launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }
      }
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1400, height: 1300 } }
    }
  ],
  webServer: {
    command: `node e2e/server.mjs dist/demo/browser ${port}`,
    cwd: '..',
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env['CI']
  }
});
