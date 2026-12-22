// Insights > Lifecycle gaps (UEP-80): every state fits one screen from 1280x585
// to 2560x1440 with no cut text, the side panel opens over the page without
// moving it, a file holds as many villages as its number says, and the page
// works by keyboard alone, is still under reduced motion, and carries no
// accessibility violation. Set SCREENSHOTS=<dir> to capture.
import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { gapsOverviewImported } from './fixtures.js'
import { signIn } from './mockApi.js'
import { countVillageRows } from './xlsx.js'

const GAPS = '/reports/gaps'
const SCREENS = [[1280, 585], [1280, 720], [1366, 768], [1536, 730], [1920, 1080], [2560, 1440]]

/** @param {{ imported?: boolean, errors?: string[] }} options
 *   imported: after a Mojri import, or before the first one. */
async function open(page, { imported = true, errors = [] } = {}) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page)
  if (imported) await page.route('**/api/v1/gaps/overview*', (route) => route.fulfill({ json: gapsOverviewImported(route.request().url()) }))
  await page.goto(GAPS)
  await expect(gap(page, 'pending_ict')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
  await still(page.locator('.ik-page'))
}

const gap = (page, key) => page.locator(`[data-gap=${key}]`)
const holders = (page) => page.locator('.gaps-holders button')
const shot = (page, name) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/gaps-${name}.png` })
/** Until what is moving in here has arrived; an endless one (a loading bar) is not waited for. */
const still = (part) => part.evaluate((el) => Promise.all(el.getAnimations({ subtree: true })
  .filter((a) => a.effect.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {}))))

async function openPanel(page, key = 'pending_ict') {
  await gap(page, key).click()
  const panel = page.getByRole('dialog')
  await still(panel)
  return panel
}

/** Nothing scrolls, no word is cut, and nothing leaves its card. */
async function fits(page) {
  const found = await page.evaluate(() => {
    const all = (sel) => [...document.querySelectorAll(sel)]
    const over = (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    // Tall digits reach past a tight line without being cut; only what clips can cut them.
    const cut = (el) => el.scrollWidth > el.clientWidth + 1 || (over(el) && getComputedStyle(el).overflowY !== 'visible')
    const words = (el) => el.textContent.trim() || el.className
    const box = (el) => el.getBoundingClientRect()
    return {
      scrolls: [document.scrollingElement, ...all('.ik-stage, .gaps-cards .ik-card')].filter(over).map((el) => el.className || el.tagName),
      cut: all('.gaps-tile, .gaps-name, .gaps-figures, .gaps-key, .gaps-empty, .ik-head h1, .ik-aside').filter(cut).map(words),
      past: all('.gaps-cards .ik-card').flatMap((card) => [...card.querySelectorAll('.gaps-tile, .gaps-key > span, .gaps-figures > span, .gaps-squares')]
        .filter((el) => { const c = box(card); const r = box(el); return r.right > c.right || r.left < c.left || r.bottom > c.bottom })).map(words),
      below: all('.gaps-cards .ik-card').filter((card) => box(card).bottom > window.innerHeight).length,
    }
  })
  expect(found).toEqual({ scrolls: [], cut: [], past: [], below: 0 })
}

const violations = async (page) => {
  const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

for (const [width, height] of SCREENS) {
  test.describe(`Lifecycle gaps ${width}×${height}`, () => {
    test.use({ viewport: { width, height } })

    test('three cards with two gaps each fit one screen', async ({ page }) => {
      const errors = []
      await open(page, { errors })
      await expect(page.locator('[data-gap]')).toHaveCount(6)
      await fits(page)
      await shot(page, `${width}x${height}`)
      expect(errors).toEqual([])
    })

    test('it fits before the first Mojri import too', async ({ page }) => {
      await open(page, { imported: false })
      await expect(page.locator('[data-gap]')).toHaveCount(4)
      await expect(page.getByText('No Mojri import yet')).toBeVisible()
      await fits(page)
      await shot(page, `no-import-${width}x${height}`)
    })

    test('the panel opens over the page, and only its list scrolls', async ({ page }) => {
      await open(page)
      const before = await gap(page, 'pending_ict').boundingBox()
      const panel = await openPanel(page)
      await expect(holders(page)).toHaveCount(31)
      expect(await gap(page, 'pending_ict').boundingBox()).toEqual(before)
      await fits(page)
      await holders(page).last().scrollIntoViewIfNeeded()
      await expect(panel.getByText('Total')).toBeInViewport()
      await expect(panel.getByRole('button', { name: 'Export villages' })).toBeInViewport()
      await shot(page, `panel-${width}x${height}`)
      await holders(page).first().click()
      await expect(panel.getByRole('link').first()).toBeVisible()
      await still(panel)
      const wide = await panel.locator('.ik-drawer-body').evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(wide).toBeLessThanOrEqual(0)
      await shot(page, `villages-${width}x${height}`)
    })
  })
}

test.describe('Lifecycle gaps', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the squares say what they are, one part at a time', async ({ page }) => {
    await open(page)
    await gap(page, 'ict_missing_in_mojri').locator('[data-part="1"]').first().hover()
    const tip = page.locator('.ik-tip')
    await expect(tip).toContainText('Unclear in file')
    await expect(tip).toContainText('108')
    await shot(page, 'tip')
    await page.keyboard.press('Escape')
    await expect(tip).toBeHidden()
  })

  test('works by keyboard: a gap, a holder, back, and out', async ({ page }) => {
    await open(page)
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      if (await gap(page, 'pending_ict').evaluate((el) => el === document.activeElement)) break
    }
    await expect(gap(page, 'pending_ict')).toBeFocused()
    await expect(page.locator('.ik-tip')).toContainText('ICT approved')
    await page.keyboard.press('Enter')
    const panel = page.getByRole('dialog', { name: 'Pending ICT approval' })
    await expect(panel).toBeVisible()
    await holders(page).nth(1).focus()
    const name = await holders(page).nth(1).getAttribute('data-holder')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name })).toBeVisible()
    await page.getByRole('button', { name: 'Back' }).press('Enter')
    await expect(holders(page).nth(1)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(gap(page, 'pending_ict')).toBeFocused()
  })

  test('a file holds the villages of its number', async ({ page }) => {
    await open(page)
    const rowsOf = async (button) => {
      const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
      return countVillageRows(await readFile(await file.path()))
    }
    expect(await rowsOf(page.getByRole('button', { name: /^Export/ }))).toBeGreaterThan(0)
    const panel = await openPanel(page)
    const button = panel.getByRole('button', { name: 'Export villages' })
    expect(await rowsOf(button)).toBe(1391)
    const held = Number((await holders(page).first().locator('b').textContent()).replace(/,/g, ''))
    await holders(page).first().click()
    expect(await rowsOf(button)).toBe(held)
  })

  test('has no accessibility violation in any state', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, { imported: false })
    expect(await violations(page)).toEqual([])
    await page.goto('about:blank')
    await open(page)
    expect(await violations(page)).toEqual([])
    const panel = await openPanel(page)
    expect(await violations(page)).toEqual([])
    await holders(page).first().click()
    await expect(panel.getByRole('link').first()).toBeVisible()
    await still(panel)
    expect(await violations(page)).toEqual([])
  })

  test('nothing moves under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await gap(page, 'pending_ict').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const moving = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.target?.closest('.ik-page, .ik-side, .ik-drawer-root')).length)
    expect(moving).toBe(0)
  })

  test('the old links still work', async ({ page }) => {
    await signIn(page)
    await page.goto('/reports/lifecycle-gaps')
    await expect(page).toHaveURL(/\/reports\/gaps/)
    await expect(gap(page, 'pending_ict')).toBeVisible()
    // The map left Lifecycle gaps (UEP-13): Insights > Map is the only map.
    await page.goto('/reports/gaps?tab=map')
    await expect(page).toHaveURL(/\/reports\/map/)
    await expect(page.getByTestId('map-dt')).toBeVisible()
  })
})
