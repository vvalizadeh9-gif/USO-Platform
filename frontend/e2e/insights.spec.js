// Admin › User activity (UEP-48, UEP-124): fits 1440x900 and 1366x768 without the page
// scrolling, and carries no serious axe violation.
//   SCREENSHOTS=<dir> npx playwright test e2e/insights.spec.js
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const ready = (page) => page.locator('.us-row').nth(5)
const PAGES = [
  { name: 'user-activity', path: '/admin/activity', ready },
  { name: 'user-activity-person', path: '/admin/activity?range=7&who=3', ready: (page) => page.getByRole('region', { name: 'Zohreh Ahmadi' }).getByText('Health check') },
  { name: 'user-activity-92-days', path: '/admin/activity?range=custom&from=2026-09-02&to=2026-12-02', ready, heavy: true },
]

async function open(page, p) {
  await signIn(page)
  await page.goto(p.path)
  await expect(p.ready(page)).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`Insights ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })
    for (const p of PAGES) {
      test(`${p.name} does not scroll the page`, async ({ page }) => {
        await open(page, p)
        const doc = await page.evaluate(() => ({
          sh: document.scrollingElement.scrollHeight, sw: document.scrollingElement.scrollWidth,
          ih: window.innerHeight, iw: window.innerWidth,
        }))
        expect(doc.sh).toBeLessThanOrEqual(doc.ih)
        expect(doc.sw).toBeLessThanOrEqual(doc.iw)
        if (process.env.SCREENSHOTS && viewport.width === 1440) {
          await page.screenshot({ path: `${process.env.SCREENSHOTS}/${p.name}-1440.png` })
        }
      })

      // 92 days are 2,200 squares: the same parts as 30 days, and slow to check.
      if (p.heavy) continue
      test(`${p.name} has no serious axe violation`, async ({ page }) => {
        await open(page, p)
        const { violations } = await new AxeBuilder({ page })
          .include('.ik-page')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
      })
    }
  })
}
