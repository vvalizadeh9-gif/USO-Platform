// UEP Home in a real browser (UEP-73): a PM signing in lands on it, the page
// never scrolls at the office sizes with everyday numbers, a number
// filters the cards, a row opens its list, and axe finds nothing in any state.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { homeSummaryPm } from './fixtures.js'
import { HOME_ROLES, REGIONAL_MANAGER, serveHome } from './homeRoles.js'
import { signIn } from './mockApi.js'
import { rpArea } from './rolesFixtures.js'

const DESKTOP = { width: 1440, height: 900 }
// The two short ones are a 1920x1080 laptop at Windows 150% and 125%.
const VIEWPORTS = [
  { width: 1280, height: 585 },
  { width: 1536, height: 730 },
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  DESKTOP,
  { width: 1920, height: 1080 },
]
const CORE_ROLES = HOME_ROLES.filter(([name]) => ['pm', 'coordinator', 'contractor'].includes(name))
const EMPTY = { ...homeSummaryPm, groups: [], totals: { ...homeSummaryPm.totals, todo: 0, todo_late: 0, todo_due_soon: 0, todo_on_time: 0, waiting: 0 } }

const numbers = (page) => page.getByRole('region', { name: 'Your numbers' })
const status = (page, key) => page.locator(`.uh-number[data-status="${key}"]`)
const queue = (page, key) => page.locator(`[data-queue="${key}"]`)
const box = (page, sel) => page.locator(sel).first().evaluate((el) => el.getBoundingClientRect().toJSON())

async function openHome(page) {
  await page.goto('/home')
  await expect(page.locator('.uh-cards')).toBeVisible()
  // The loading cards sit in the same place, and give way to the real ones.
  await expect(page.locator('.uh-bones')).toHaveCount(0)
  await page.waitForLoadState('networkidle')
}

/** The page's own scroll: the document, and the outlet that holds Home. */
async function expectNoScroll(page) {
  const over = await page.evaluate(() => [document.scrollingElement, document.querySelector('.page-outlet')]
    .map((el) => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]))
  for (const [down, across] of over) {
    expect(down).toBeLessThanOrEqual(0)
    expect(across).toBeLessThanOrEqual(0)
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    test('a PM lands on Home, and everything is on the first screen', async ({ page }) => {
      await signIn(page)
      await page.goto('/')
      await expect(page).toHaveURL(/\/home$/)
      await expect(page.getByRole('heading', { name: 'Your work' })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expectNoScroll(page)
      for (const sel of ['.uh-numbers', '.hf-footer']) await expect(page.locator(sel).first()).toBeInViewport({ ratio: 1 })
      for (const row of await page.locator('.uh-row, .uh-app').all()) await expect(row).toBeInViewport({ ratio: 1 })
    })

    for (const [name, who, summary] of CORE_ROLES) {
      test(`${name}: the work and the Apps list line up, and nothing scrolls`, async ({ page }) => {
        await signIn(page, who)
        await serveHome(page, summary)
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await openHome(page)
        const [card, apps] = await Promise.all([box(page, '.uh-work .uh-card'), box(page, '.uh-app-groups')])
        expect(Math.abs(card.top - apps.top)).toBeLessThanOrEqual(1)
        await expectNoScroll(page)
      })
    }
  })
}

test.describe('Home', () => {
  test.use({ viewport: DESKTOP })

  test('has its own top bar and no side bar', async ({ page }) => {
    await signIn(page)
    await openHome(page)
    await expect(page.getByTestId('home-top-bar')).toBeVisible()
    await expect(page.locator('.uep-rail')).toHaveCount(0)
    await expect(page.getByTestId('page-header')).toHaveCount(0)
    await expect(page.getByTestId('shell-header')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)/)
  })

  test('is always light, and so is the page opened from it, whatever theme is stored', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('uep-theme', 'dark'))
    await signIn(page)
    await openHome(page)
    await expect(page.locator('body')).toHaveClass(/light/)
    await page.goto('/admin/activity')
    await expect(page.locator('body')).toHaveClass(/light/)
  })

  test('is never zoomed: a big monitor takes one size up, and no more', async ({ page }) => {
    await signIn(page)
    const sizes = []
    for (const viewport of [DESKTOP, { width: 2560, height: 1440 }]) {
      await page.setViewportSize(viewport)
      await openHome(page)
      sizes.push(await page.evaluate(() => ['h1', '.uh-row b', '.uh-count', '.uh-number b'].map((sel) => {
        const css = getComputedStyle(document.querySelector(`.uep-home-page ${sel}`))
        return [parseFloat(css.fontSize), css.zoom]
      })))
    }
    for (const [i, [size, zoom]] of sizes[1].entries()) {
      expect(zoom).toBe('1')
      expect(size).toBeGreaterThanOrEqual(sizes[0][i][0])
      expect(size).toBeLessThanOrEqual(sizes[0][i][0] + 3)
    }
  })

  test('below 1100px the Apps list drops under the work cards', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 })
    await signIn(page)
    await openHome(page)
    const [apps, cards] = await Promise.all([box(page, '.uh-app-groups'), box(page, '.uh-cards')])
    expect(apps.top).toBeGreaterThan(cards.bottom)
  })

  test('the entrance plays once: a refresh and a filter never replay it', async ({ page }) => {
    await page.clock.install()
    let loads = 0
    page.on('request', (req) => { if (req.url().endsWith('/api/v1/me/home')) loads += 1 })
    await signIn(page)
    await openHome(page)
    await page.clock.runFor(3000)
    await page.waitForTimeout(1500)
    await page.evaluate(() => {
      window.started = []
      document.addEventListener('animationstart', (e) => window.started.push(e.animationName))
    })
    const before = loads
    await page.clock.runFor(61000)
    await expect.poll(() => loads).toBeGreaterThan(before)
    await status(page, 'late').click()
    await expect(page.getByTestId('filter-chip')).toBeVisible()
    await page.waitForTimeout(400)
    const entrance = await page.evaluate(() => window.started.filter((n) => ['uh-drop', 'uh-word', 'uh-rise'].includes(n)))
    expect(entrance).toEqual([])
  })

  test('with reduced motion nothing runs and there is no pause button', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page)
    await openHome(page)
    const running = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect.target.closest('.uep-home-page')).length)
    expect(running).toBe(0)
    await expect(page.getByRole('button', { name: /background motion/ })).toBeHidden()
  })

  // UEP-27 §9: the PM's journey from a number to the file.
  test('a PM filters to Late, opens DT assignment, sees late sites first and exports them', async ({ page }) => {
    await signIn(page)
    await openHome(page)
    await status(page, 'late').click()
    await expect(page.getByTestId('filter-chip')).toContainText('Late only')
    await expect(page.getByTestId('count-dt_assign')).toHaveText(/^1/)
    await expect(queue(page, 'ict_pending')).toHaveCount(0)

    await queue(page, 'dt_assign').click()
    const panel = page.getByRole('dialog')
    await expect(panel.getByRole('heading', { level: 2 })).toContainText('Drive test assignment')
    await expect(panel.getByRole('button', { name: /^Late/, pressed: true })).toBeVisible()
    await expect(panel.locator('.hd-item').first()).toBeVisible()
    const statuses = await panel.locator('.hd-item').evaluateAll((els) => els.map((el) => el.dataset.status))
    expect(statuses.every((s) => s === 'late')).toBe(true)

    const download = page.waitForEvent('download')
    await panel.getByRole('button', { name: 'Export to Excel' }).click()
    expect((await download).suggestedFilename()).toMatch(/^UEP_.+\.xlsx$/)

    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(queue(page, 'dt_assign')).toBeFocused()
  })

  test('the panel never makes the page scroll; its list scrolls inside', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await signIn(page)
    await openHome(page)
    await queue(page, 'ict_pending').click()
    await expect(page.locator('.hd-item').first()).toBeVisible()
    await expectNoScroll(page)
    expect(await page.locator('.hd-list').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  })
})

// Every state, as the person sees it: axe finds nothing at all.
async function violations(page, include) {
  await page.waitForTimeout(1500) // the entrance has finished: axe reads final colours
  const { violations: found } = await new AxeBuilder({ page }).include(include)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

const STATES = [
  { name: 'a normal day', ready: '.uh-cards' },
  { name: 'filtered to Late', ready: '.uh-cards', act: (page) => status(page, 'late').click() },
  { name: 'filtered to With others', ready: '.uh-cards', act: (page) => status(page, 'waiting').click() },
  { name: 'all caught up', ready: '.uh-message', prepare: (page) => serveHome(page, EMPTY) },
  { name: 'loading', ready: '.uh-bones', prepare: (page) => page.route('**/api/v1/me/home', () => {}) },
  {
    name: 'failed',
    ready: '.uh-message.is-bad',
    prepare: (page) => page.route('**/api/v1/me/home', (r) => r.fulfill({ status: 500, body: '{}' })),
  },
  {
    name: 'no access',
    ready: '.uh-message',
    prepare: (page) => page.route('**/api/v1/me/home', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"No"}' })),
  },
  {
    name: 'the region landing',
    who: REGIONAL_MANAGER,
    ready: '[data-measure]',
    prepare: (page) => page.route('**/api/v1/kpi/area**', (r) => r.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(rpArea(r.request().url())),
    })),
  },
  { name: 'the account menu', ready: '.uh-cards', act: (page) => page.getByRole('button', { name: 'Account menu' }).click() },
  { name: 'the list panel', ready: '.uh-cards', include: '.hd-panel', act: (page) => queue(page, 'dt_assign').click() },
]

test.describe('Home accessibility', () => {
  test.use({ viewport: DESKTOP })
  for (const { name, who, ready, prepare, act, include = '.uep-home-page' } of STATES) {
    test(`${name}: no axe violations`, async ({ page }) => {
      await signIn(page, who)
      await prepare?.(page)
      await page.goto('/home')
      await expect(page.locator(ready).first()).toBeVisible()
      await act?.(page)
      expect(await violations(page, include)).toEqual([])
    })
  }

  test('the numbers are named, pressable buttons', async ({ page }) => {
    await signIn(page)
    await openHome(page)
    await expect(numbers(page).getByRole('link')).toHaveCount(0)
    await expect(numbers(page).getByRole('button', { name: /^\d+ To do$/, pressed: true })).toBeVisible()
    await expect(numbers(page).getByRole('button', { name: /^\d+ With others$/ })).toBeVisible()
  })
})
