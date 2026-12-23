// The one-row top bar of the framed pages (shell/framedPages.js) on User activity, at 1440×900 and
// 1366×768, light whichever theme is stored; Home has its own (home.spec.js). The title row is exactly
// 48px, the page does not scroll, and nothing logs a console error.
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const PAGES = [
  { name: 'User activity', path: '/admin/activity', fits: true },
]

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  for (const theme of ['light', 'dark']) {
    test.describe(`${viewport.width}×${viewport.height}, ${theme} stored`, () => {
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
          const header = page.getByTestId('page-header')
          await expect(header).toHaveCount(1)
          expect((await header.boundingBox()).height).toBe(48)
          await expect(page.locator('.uep-header')).toHaveCount(0)
          await expect(page.locator('body')).toHaveClass(/light/)
          await expect(page.getByRole('complementary', { name: 'Side bar' })).toBeVisible()
          if (p.fits) {
            const doc = await page.evaluate(() => [document.scrollingElement.scrollHeight, window.innerHeight])
            expect(doc[0]).toBeLessThanOrEqual(doc[1])
          }
          expect(errors).toEqual([])
        })
      }
    })
  }
}

test.describe('page header interactions', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Ctrl K and / focus the search', async ({ page }) => {
    await signIn(page)
    await page.goto('/admin/activity')
    await expect(page.getByTestId('page-header')).toBeVisible()
    const search = page.getByRole('combobox', { name: 'Search sites, villages, provinces and pages' })
    await page.keyboard.press('Control+k')
    await expect(search).toBeFocused()
    await page.keyboard.press('Escape')
    await page.locator('body').click({ position: { x: 700, y: 600 } })
    await page.keyboard.press('/')
    await expect(search).toBeFocused()
    await page.keyboard.press('Escape')
  })
})
