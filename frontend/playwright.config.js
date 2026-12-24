import { defineConfig } from '@playwright/test'

// Layout tests: the app on Vite's dev server with the API mocked in the page
// (e2e/mockApi.js), so they run without a backend or a database.
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  fullyParallel: true,
  // Playwright takes half the processors: one, on GitHub's runner for a private
  // repository. The pages wait more than they compute, so three fit.
  workers: process.env.CI ? 3 : undefined,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM }
      : undefined,
  },
  webServer: {
    command: 'npx vite --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
})
