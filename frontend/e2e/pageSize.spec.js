// The compact size needs no page zoom: every screen is drawn at full size, the
// page fills the window, and what is placed by hand stands at its field.
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'

const SCREENS = [
  ['1920x1080 at 100%', { viewport: { width: 1920, height: 945 }, deviceScaleFactor: 1 }],
  ['1920x1080 at 125%', { viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 }],
  ['1920x1080 at 150%', { viewport: { width: 1280, height: 585 }, deviceScaleFactor: 1.5 }],
]

const filled = () => {
  // Text is measured in part pixels, so one pixel over is not a wider page.
  const { height, right } = document.querySelector('.ik-page').getBoundingClientRect()
  return {
    zoom: Number(getComputedStyle(document.documentElement).zoom),
    height: Math.round(height - innerHeight),
    wider: right > innerWidth + 1 || document.scrollingElement.scrollWidth > innerWidth + 1,
  }
}

for (const [name, use] of SCREENS) {
  test.describe(name, () => {
    test.use(use)

    test('a page fills the window at full size, and a list opens at its field', async ({ page }) => {
      await signIn(page, PM)
      await page.goto('/health-check')
      await expect(page.locator('.wk-work')).toBeVisible()
      expect(await page.evaluate(filled)).toEqual({ zoom: 1, height: 0, wider: false })
      const field = page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: /:/ }).first()
      await field.click()
      const at = await field.boundingBox()
      const menu = await page.getByRole('listbox').boundingBox()
      expect(Math.abs(menu.y - (at.y + at.height))).toBeLessThan(24)
      expect(menu.x).toBeLessThan(at.x + at.width)
      expect(menu.x + menu.width).toBeGreaterThan(at.x)
    })
  })
}
