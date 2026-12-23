// Contractor pages on a phone (UEP-13 §3.15): at 390×844 nothing scrolls
// sideways, the bottom bar is there with 44px tap targets, and the
// lifecycle strip's chips never overlap. (The arcs on Home's band are wider
// than the screen and clipped by it.)
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const PAGES = [
  { name: 'Home', path: '/home' },
  { name: 'Health check', path: '/my-health-check' },
  { name: 'In progress', path: '/my-drive-tests' },
  { name: 'My submissions', path: '/my-submissions' },
  { name: 'Results', path: '/filing/ict' },
  { name: 'Explorer', path: '/explorer' },
  { name: 'Explorer site', path: '/explorer/sites/3' },
  { name: 'Monthly plan', path: '/monthly-plan' },
]

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

for (const p of PAGES) {
  test(`${p.name} fits a phone`, async ({ page }) => {
    await signIn(page, F.CONTRACTOR)
    await page.goto(p.path)
    await page.waitForLoadState('networkidle')

    const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll('.page-outlet *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1
        && getComputedStyle(el).position !== 'fixed' && !el.closest('.lifecycle, .uep-page-header-tabs, .uep-band-waves, .xp-table, .wk-rows')).length,
    )
    expect(wide).toBe(0)

    const bar = page.getByRole('navigation', { name: 'Main' })
    await expect(bar).toBeVisible()
    for (const item of await bar.locator('a, button').all()) {
      expect((await item.boundingBox()).height).toBeGreaterThanOrEqual(44)
    }

    const cells = await page.locator('.lifecycle-cell').evaluateAll((els) => els.map((el) => el.getBoundingClientRect()))
    for (let i = 1; i < cells.length; i += 1) expect(cells[i].left).toBeGreaterThanOrEqual(cells[i - 1].right - 0.5)
  })
}
