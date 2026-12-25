import { defineConfig } from '@playwright/test'

// Layout tests: the app on Vite's dev server with the API mocked in the page
// (e2e/mockApi.js), so they run without a backend or a database.
export default defineConfig({
  testDir: './e2e',
  // Twice the time on GitHub: its runner for a private repository has two
  // processors, and an accessibility check of a large page takes 25 s there.
  timeout: process.env.CI ? 60000 : 30000,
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
