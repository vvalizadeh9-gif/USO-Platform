// Insights › Daybook (UEP-43b; its own page since UEP-48): one screen at 1440x900 and 1366x768
// with the page never scrolling (the rows and the activity list scroll inside
// their cards), and no serious axe violation. Screenshots for the PR:
//   SCREENSHOTS=<dir> npx playwright test e2e/insightsDaybook.spec.js
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import * as D from './daybookFixtures.js'
import { signIn } from './mockApi.js'

const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function open(page, user, path) {
  await signIn(page, user)
  await page.route('**/api/v1/kpi/daybook/**', (route) => {
    const url = route.request().url()
    const p = new URL(url).pathname
    if (p.endsWith('/summary')) return json(route, D.summary(url))
    if (p.endsWith('/feed/new')) return json(route, D.feedNew())
    if (p.endsWith('/feed')) return json(route, D.feed())
    if (p.endsWith('/drill')) return json(route, D.drill())
    return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'x' })
  })
  await page.goto(path)
  await expect(page.getByRole('button', { name: /^DT done/ }).first()).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('list').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
}

const CASES = [
  { name: 'pm-day', user: F.PM, path: '/reports/daybook' },
  { name: 'pm-month', user: F.PM, path: '/reports/daybook?period=month' },
  { name: 'pm-two-filters', user: F.PM, path: '/reports/daybook?lens=province&contractor=PCOM&coordinator=Hossein', letter: true },
  { name: 'contractor', user: F.CONTRACTOR, path: '/reports/daybook' },
]

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`Daybook ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    for (const c of CASES) {
      test(`${c.name} does not scroll the page`, async ({ page }) => {
        await open(page, c.user, c.path)
        if (c.letter) await page.getByRole('button', { name: /villages,/ }).first().click()
        const doc = await page.evaluate(() => ({
          sh: document.scrollingElement.scrollHeight, sw: document.scrollingElement.scrollWidth,
          ih: window.innerHeight, iw: window.innerWidth,
        }))
        expect(doc.sh).toBeLessThanOrEqual(doc.ih)
        expect(doc.sw).toBeLessThanOrEqual(doc.iw)
        const [sh, ch] = await page.locator('.rp-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
        expect(sh).toBeLessThanOrEqual(ch)
        for (const sel of ['.dbk-tiles', '.dbk-card', '.dbk-feed']) {
          const r = await page.locator(sel).evaluate((el) => {
            const b = el.getBoundingClientRect()
            return { bottom: b.bottom, right: b.right }
          })
          expect(r.bottom, sel).toBeLessThanOrEqual(viewport.height)
          expect(r.right, sel).toBeLessThanOrEqual(viewport.width)
        }
        // Both lists carry the overflow.
        for (const sel of ['.dbk-rows', '.dbk-feed-scroll']) {
          const [s, h] = await page.locator(sel).evaluate((el) => [el.scrollHeight, el.clientHeight])
          expect(s, sel).toBeGreaterThanOrEqual(h)
        }
        if (process.env.SCREENSHOTS && viewport.width === 1440) {
          await page.screenshot({ path: `${process.env.SCREENSHOTS}/daybook-${c.name}-1440.png` })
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

test.describe('Daybook behaviour', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a row adds a chip to the URL, a tile figure opens the panel', async ({ page }) => {
    await open(page, F.PM, '/reports/daybook')
    await page.getByRole('button', { name: 'Filter by Contractor PCOM' }).click()
    await expect(page).toHaveURL(/\/reports\/daybook\?contractor=PCOM$/)
    await expect(page.getByRole('button', { name: 'Remove filter PCOM' })).toBeVisible()
    await page.getByRole('button', { name: /^ICT approved: 98 villages/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText('روستای 1', { exact: true })).toBeVisible()
  })

  test('the period is a URL query and survives a reload', async ({ page }) => {
    await open(page, F.PM, '/reports/daybook')
    await page.getByRole('button', { name: 'Month' }).click()
    await expect(page).toHaveURL(/\/reports\/daybook\?period=month$/)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
  })
})
