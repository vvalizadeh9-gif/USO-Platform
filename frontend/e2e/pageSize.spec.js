// The page at 90% on a 1920x1080 screen that Windows enlarges to 125% (UEP-96):
// it fills the window, and what is placed by hand stands at its field.
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'

const pageZoom = (page) => page.evaluate(() => Number(getComputedStyle(document.documentElement).zoom))

test.describe('at 125%', () => {
  test.use({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 })

  test('a page fills the window, and a list opens at its field', async ({ page }) => {
    await signIn(page, PM)
    await page.goto('/health-check')
    await expect(page.locator('.wk-work')).toBeVisible()
    expect(await pageZoom(page)).toBeCloseTo(0.9)
    const filled = await page.evaluate(() => {
      const { width, height } = document.querySelector('.ik-page').getBoundingClientRect()
      const { scrollHeight, scrollWidth } = document.scrollingElement
      return { height: Math.round(height - innerHeight), right: width <= innerWidth, over: [scrollHeight > innerHeight / 0.9 + 1, scrollWidth > innerWidth / 0.9 + 1] }
    })
    expect(filled).toEqual({ height: 0, right: true, over: [false, false] })
    const field = page.getByRole('group', { name: 'Filters' }).getByRole('button').first()
    await field.click()
    const at = await field.boundingBox()
    const menu = await page.getByRole('listbox').boundingBox()
    expect(Math.abs(menu.y - (at.y + at.height))).toBeLessThan(24)
    expect(menu.x).toBeLessThan(at.x + at.width)
    expect(menu.x + menu.width).toBeGreaterThan(at.x)
  })
})

for (const [name, use] of [
  ['a screen that is not enlarged', { viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1 }],
  ['a browser already at 90%', { viewport: { width: 1707, height: 811 }, deviceScaleFactor: 1.125 }],
]) {
  test.describe(name, () => {
    test.use(use)
    test('stays at full size', async ({ page }) => {
      await signIn(page, PM)
      await page.goto('/health-check')
      expect(await pageZoom(page)).toBe(1)
    })
  })
}
