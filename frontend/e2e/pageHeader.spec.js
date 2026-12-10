// UEP-47 smoke: the one 52px page header (Design C) on Home, Drive Test,
// each Acceptance tab and the Explorer list, at 1440×900 and 1366×768, in
// both themes. The header is exactly 52px, the two dashboards do not
// scroll, and nothing logs a console error.
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const PAGES = [
  { name: 'Home', path: '/home', header: 'shell-header' },
  { name: 'Drive Test', path: '/reports/drive-test', ready: 'Month by month', fits: true },
  { name: 'Acceptance', path: '/reports/acceptance', ready: 'Month by month', fits: true },
  { name: 'Acceptance ICT', path: '/reports/acceptance?tab=ict', ready: 'Month by month', fits: true },
  { name: 'Acceptance CRA', path: '/reports/acceptance?tab=cra', ready: 'Month by month', fits: true },
  { name: 'Explorer', path: '/explorer', ready: 'Explorer', header: 'shell-header' },
]

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  for (const theme of ['light', 'dark']) {
    test.describe(`${viewport.width}×${viewport.height} ${theme}`, () => {
      test.use({ viewport })
      for (const p of PAGES) {
        test(p.name, async ({ page }) => {
          const errors = []
          page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
          page.on('pageerror', (e) => errors.push(e.message))
          await page.addInitScript((t) => localStorage.setItem('uep-theme', t), theme)
          await signIn(page)
          await page.goto(p.path)
          if (p.ready) await expect(page.getByRole('heading', { name: p.ready }).first()).toBeVisible()
          await page.waitForLoadState('networkidle')
          const header = page.getByTestId(p.header ?? 'page-header')
          await expect(header).toHaveCount(1)
          expect((await header.boundingBox()).height).toBe(52)
          await expect(page.locator('.uep-header')).toHaveCount(0)
          await expect(page.locator('body')).toHaveClass(new RegExp(theme))
          await expect(page.getByRole('complementary', { name: 'Side bar' })).toBeVisible()
          if (p.fits) {
            const doc = await page.evaluate(() => [document.scrollingElement.scrollHeight, window.innerHeight])
            expect(doc[0]).toBeLessThanOrEqual(doc[1])
            const [sh, ch] = await page.locator('.dtx').evaluate((el) => [el.scrollHeight, el.clientHeight])
            expect(sh).toBeLessThanOrEqual(ch)
          }
          expect(errors).toEqual([])
        })
      }
    })
  }
}

test.describe('page header interactions', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Ctrl K and / focus the search; the filter popover applies at once', async ({ page }) => {
    await signIn(page)
    await page.goto('/reports/acceptance')
    await expect(page.getByRole('heading', { name: 'Month by month' })).toBeVisible()
    const search = page.getByRole('combobox', { name: 'Search sites, villages, provinces and pages' })
    await page.keyboard.press('Control+k')
    await expect(search).toBeFocused()
    await page.keyboard.press('Escape')
    await page.locator('body').click({ position: { x: 700, y: 600 } })
    await page.keyboard.press('/')
    await expect(search).toBeFocused()
    await page.keyboard.press('Escape')

    const filters = page.getByRole('button', { name: /^Filters:/ })
    await filters.click()
    const panel = page.getByRole('dialog', { name: 'Filters' })
    await panel.getByRole('group', { name: 'Count by' }).getByRole('button', { name: 'Sites' }).click()
    await expect(filters).toHaveAttribute('aria-label', /Sites/)
    await page.keyboard.press('Escape')
    await expect(filters).toBeFocused()
  })
})
