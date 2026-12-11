// Insights › Ranking (UEP-44; its own page since UEP-48): one screen at 1440x900 and 1366x768
// with the page never scrolling, and no serious axe violation. At 1440x900,
// with the real group sizes, no list scrolls. Screenshots and a recording:
//   SCREENSHOTS=<dir> npx playwright test e2e/insightsRanking.spec.js
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { rankingDrill, rankingPayload } from './rankingFixtures.js'
import { signIn } from './mockApi.js'

const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function open(page, user, path, { canEdit = true } = {}) {
  await signIn(page, user)
  await page.route('**/api/v1/kpi/ranking**', (route) => {
    const p = new URL(route.request().url()).pathname
    if (route.request().method() === 'PUT') return json(route, { rules: rankingPayload().rules })
    if (p.endsWith('.xlsx')) return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'x' })
    if (p.endsWith('/drill')) return json(route, rankingDrill())
    return json(route, rankingPayload({ canEdit }))
  })
  await page.goto(path)
  await expect(page.getByRole('region', { name: 'Contractors' })).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
}

const CASES = [
  { name: 'points-pm', user: F.PM, path: '/reports/ranking?step=9' },
  { name: 'points-contractor', user: F.CONTRACTOR, path: '/reports/ranking?step=9', canEdit: false },
  { name: 'approvals-both-approved', user: F.PM, path: '/reports/ranking?mode=approvals&step=9' },
  { name: 'approvals-ict-remaining', user: F.PM, path: '/reports/ranking?mode=approvals&tech=ict&show=remaining&step=9' },
]

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`Ranking ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport })

    for (const c of CASES) {
      test(`${c.name} does not scroll the page`, async ({ page }) => {
        await open(page, c.user, c.path, c)
        const doc = await page.evaluate(() => ({
          sh: document.scrollingElement.scrollHeight, sw: document.scrollingElement.scrollWidth,
          ih: window.innerHeight, iw: window.innerWidth,
        }))
        expect(doc.sh).toBeLessThanOrEqual(doc.ih)
        expect(doc.sw).toBeLessThanOrEqual(doc.iw)
        const [sh, ch] = await page.locator('.rp-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
        expect(sh).toBeLessThanOrEqual(ch)
        if (viewport.height === 900) {
          // Real group sizes fit without the lists scrolling.
          for (const el of await page.locator('.rk-list').all()) {
            const [s, h] = await el.evaluate((n) => [n.scrollHeight, n.clientHeight])
            expect(s).toBeLessThanOrEqual(h)
          }
        }
        if (process.env.SCREENSHOTS && viewport.width === 1440) {
          await page.screenshot({ path: `${process.env.SCREENSHOTS}/ranking-${c.name}-1440.png` })
        }
      })

      test(`${c.name} has no serious axe violation`, async ({ page }) => {
        await open(page, c.user, c.path, c)
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
      })
    }
  })
}

test('plays from the first step to the last (recorded)', async ({ browser }) => {
  test.setTimeout(60000)
  const dir = process.env.SCREENSHOTS || 'test-results'
  const context = await browser.newContext({
    baseURL: 'http://localhost:4173', viewport: { width: 1440, height: 900 }, recordVideo: { dir: `${dir}/video`, size: { width: 1440, height: 900 } },
  })
  const page = await context.newPage()
  await signIn(page, F.PM)
  await page.route('**/api/v1/kpi/ranking**', (route) => json(route, rankingPayload()))
  await page.goto('/reports/ranking')
  await expect(page.getByRole('region', { name: 'Contractors' })).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible({ timeout: 40000 })
  await expect(page.getByRole('region', { name: 'Contractors' }).getByText('Paused · W10')).toBeVisible()
  await page.waitForTimeout(1500)
  await context.close()
})
