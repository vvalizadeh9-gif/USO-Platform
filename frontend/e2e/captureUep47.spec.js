// UEP-47 before/after screenshots for the PR: Drive Test, Acceptance and the
// Explorer list, light and dark, at 1440 and 1366. Skipped in a normal run:
//   UEP47_CAPTURE_DIR=<out-dir> npx playwright test e2e/captureUep47.spec.js --trace off
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const out = process.env.UEP47_CAPTURE_DIR
const PAGES = [
  { name: 'drive-test', path: '/reports/drive-test', ready: 'Month by month' },
  { name: 'acceptance', path: '/reports/acceptance', ready: 'Month by month' },
  { name: 'explorer', path: '/explorer', ready: 'Explorer' },
]

test.skip(!out, 'set UEP47_CAPTURE_DIR to take the screenshots')

for (const width of [1440, 1366]) {
  for (const theme of ['light', 'dark']) {
    for (const p of PAGES) {
      test(`${p.name} ${theme} ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 })
        await page.addInitScript((t) => {
          localStorage.setItem('uep-theme', t)
          localStorage.setItem('uep-theme-dt', t)
        }, theme)
        await signIn(page)
        await page.goto(p.path)
        await expect(page.getByRole('heading', { name: p.ready }).first()).toBeVisible()
        await page.waitForLoadState('networkidle')
        await page.waitForTimeout(600)
        await page.screenshot({ path: `${out}/${p.name}-${theme}-${width}.png` })
      })
    }
  }
}
