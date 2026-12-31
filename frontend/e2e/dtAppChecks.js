// What every page of the Drive test app is held to (UEP-83): one screen, no
// cut words, WCAG 2.2 AA, and still when motion is reduced.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'

/** The office screens, and laptops at 125% and 150% in Windows. */
export const SIZES = [[1280, 585], [1280, 720], [1366, 768], [1536, 730], [1920, 1080], [2560, 1440]]
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** @typedef {{ name: string, path: string, title: string, user?: object, empty?: boolean, row?: string, press?: RegExp, setUp?: (page: import('@playwright/test').Page) => Promise<void> }} AppPage */

/** Signs in, opens a page and waits until it is drawn. @param {AppPage} p */
export async function open(page, { path, title, user = PM, setUp, row, press }) {
  await signIn(page, user)
  await setUp?.(page)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
  await expect(page.locator('.wk-work, .dta-nothing')).toBeVisible()
  if (row) await page.locator('.wk-rows tbody tr', { hasText: row }).click()
  if (press) await page.getByRole('button', { name: press }).click()
  await page.waitForLoadState('networkidle')
}

/** What is wider than its box: lists and bodies that would scroll sideways,
 * and words that are cut without a tip that has the whole of them. */
const overflow = (page) => page.evaluate(() => {
  const over = (el) => el.scrollWidth > el.clientWidth + 1
  const words = (el) => `${el.tagName}.${el.className} ${el.textContent.trim().slice(0, 40)}`
  const all = (selector) => [...document.querySelectorAll(selector)]
  const page = document.scrollingElement
  return {
    page: [Math.max(0, page.scrollHeight - innerHeight), Math.max(0, page.scrollWidth - innerWidth)],
    stage: all('.ik-stage').map((el) => Math.max(0, el.scrollHeight - el.clientHeight - 1)),
    wide: all('.wk-rows, .wk-body, .dta-batches, .ik-drawer-body').filter(over).map(words),
    cut: all('.dta-page button, .dta-page th, .dta-page .dta-chip, .dta-page h1, .dta-page h2, .dta-page footer p, .ik-drawer-root button, .ik-drawer-root h2')
      .filter((el) => el.clientWidth > 1 && getComputedStyle(el).display !== 'inline' && !el.title && !el.querySelector('[title]') && over(el)).map(words),
  }
})
const NOTHING_OVER = { page: [0, 0], stage: [0], wide: [], cut: [] }

export const expectOneScreen = async (page) => expect(await overflow(page)).toEqual(NOTHING_OVER)

/** What axe finds once everything stands still. */
export async function axe(page) {
  await page.waitForTimeout(700)
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)
}

/** The checks every page has to pass. @param {AppPage[]} pages */
export function checkPages(pages) {
  for (const [width, height] of SIZES) {
    test.describe(`${width}x${height}`, () => {
      test.use({ viewport: { width, height } })
      for (const p of pages) {
        test(`${p.name} is one screen, and nothing is cut`, async ({ page }) => {
          await open(page, p)
          await expectOneScreen(page)
          const foot = page.locator('.wk-foot button').last()
          if (await foot.count()) await expect(foot).toBeInViewport({ ratio: 1 })
          if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${p.name.replace(/\W+/g, '-')}-${width}.png` })
        })
      }
    })
  }

  test.describe('WCAG 2.2 AA', () => {
    test.use({ viewport: { width: 1536, height: 730 } })
    for (const p of pages) {
      test(p.name, async ({ page }) => {
        await open(page, p)
        expect(await axe(page)).toEqual([])
      })
    }
  })

  test('reduced motion stops every animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, pages[0])
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 1).length)
    expect(running).toBe(0)
  })
}
