// Insights › Map, Month book and Admin › User activity (UEP-48): each fits
// 1440x900 and 1366x768 without the page scrolling, and carries no serious
// axe violation; the map's legend, pick and Esc work in a real browser.
//   SCREENSHOTS=<dir> npx playwright test e2e/insights.spec.js
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const PAGES = [
  { name: 'map-ict', path: '/reports/map', ready: (page) => page.getByTestId('map-finding') },
  { name: 'map-cra', path: '/reports/map?tab=cra', ready: (page) => page.getByTestId('map-finding') },
  { name: 'month-book', path: '/reports/month-book', ready: (page) => page.getByText('Who delivered it') },
  { name: 'month-book-compare', path: '/reports/month-book?month=1405-08&compare=1405-07', ready: (page) => page.getByText('Compared with Mehr 1405') },
  { name: 'user-activity', path: '/admin/activity', ready: (page) => page.getByText('Quiet users').first() },
  { name: 'user-activity-30', path: '/admin/activity?range=30', ready: (page) => page.getByText('Quiet users').first() },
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

      test(`${p.name} has no serious axe violation`, async ({ page }) => {
        await open(page, p)
        const { violations } = await new AxeBuilder({ page })
          .include('.ins')
          // Map labels can sit partly over a neighbouring shape and stay
          // legible through their halo, which axe cannot see in SVG. Their ink
          // against their own band is checked in coverageMapBands.test.js.
          .exclude('.ins-ml')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
      })
    }
  })
}

test.describe('Map behaviour', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the legend isolates a band on click; a pick lifts the shape; Esc clears it', async ({ page }) => {
    await open(page, PAGES[0])
    const band = page.getByRole('group', { name: 'Approval rate bands' }).getByRole('button').nth(5)
    await band.click()
    await expect(page.locator('svg.ins-msvg')).toHaveAttribute('data-band', '5')
    await band.click()
    const first = page.getByRole('group', { name: /ranked, lowest first/ }).getByRole('button').first()
    await first.click()
    await expect(page.getByRole('region', { name: /detail$/ })).toContainText('#1 of')
    await expect(page.locator('path.ins-shape.is-on')).toHaveCount(1)
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/map-picked-1440.png` })
    await page.keyboard.press('Escape')
    await expect(page.locator('path.ins-shape.is-on')).toHaveCount(0)
  })
})
