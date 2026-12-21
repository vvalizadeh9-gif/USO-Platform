// Insights › Ranking (UEP-44; its own page since UEP-48): one screen at 1440x900 and 1366x768
// with the page never scrolling, and no serious axe violation. At 1440x900,
// with the real group sizes, no list scrolls. Screenshots and a recording:
//   SCREENSHOTS=<dir> npx playwright test e2e/insightsRanking.spec.js
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const person = (name, qty, score) => ({
  name, qty, score, villages: 100, done: 60, plan: 30, returned: 2, filed: 20, parts: { plan: 30, completion: 30, quality: 18 },
})
const names = (prefix, n) => Array.from({ length: n }, (_, i) => person(`${prefix} ${i + 1}`, 120 - i * 17, 90 - i * 6))
const scorePayload = () => ({ groups: { contractor: names('Contractor', 6), coordinator: names('Coordinator', 6), regional_manager: names('RM', 4) } })

const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function open(page, user, path) {
  await signIn(page, user)
  await page.route('**/api/v1/kpi/ranking/score**', (route) => json(route, scorePayload()))
  await page.goto(path)
  await expect(page.getByRole('region', { name: 'Contractors' })).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
}

const CASES = [
  { name: 'both-approved', user: F.PM, path: '/reports/ranking' },
  { name: 'ict-by-qty', user: F.PM, path: '/reports/ranking?tech=ict&by=qty' },
]

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`Ranking ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport })

    for (const c of CASES) {
      test(`${c.name} does not scroll the page`, async ({ page }) => {
        await open(page, c.user, c.path)
        const doc = await page.evaluate(() => ({
          sh: document.scrollingElement.scrollHeight, sw: document.scrollingElement.scrollWidth,
          ih: window.innerHeight, iw: window.innerWidth,
        }))
        expect(doc.sh).toBeLessThanOrEqual(doc.ih)
        expect(doc.sw).toBeLessThanOrEqual(doc.iw)
        const [sh, ch] = await page.locator('.rp-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
        expect(sh).toBeLessThanOrEqual(ch)
        if (process.env.SCREENSHOTS && viewport.width === 1440) {
          await page.screenshot({ path: `${process.env.SCREENSHOTS}/ranking-${c.name}-1440.png` })
        }
      })

      test(`${c.name} has no serious axe violation`, async ({ page }) => {
        await open(page, c.user, c.path)
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
      })
    }
  })
}
