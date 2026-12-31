// The Drive test dashboard (UEP-04, redesigned in UEP-45, UEP-74 and UEP-122): every
// view fits one screen from 1280x720 to 2560x1440 with nothing cut off and no
// console error, also with the largest numbers and longest names; it works by
// keyboard, is still under reduced motion, gives the theme back, and carries no
// accessibility violation. Set SCREENSHOTS=<dir> to capture.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { CONTRACTOR } from './fixtures.js'
import { dtxContractor, dtxDashboard, dtxFor } from './dtxFixtures.js'
import { signIn } from './mockApi.js'

const PATH = '/reports/drive-test'
const SCREENS = [[1280, 720], [1366, 650], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440]]
const DASHBOARD = /\/api\/v1\/drive-test\/dashboard(\?|$)/

const serve = (page, bodyOf) => page.route(DASHBOARD, (route) => route.fulfill({
  status: 200, contentType: 'application/json', body: JSON.stringify(bodyOf(route.request().url())),
}))

async function open(page, { path = PATH, errors = [], user, body } = {}) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, user)
  if (body) await serve(page, () => body)
  await page.goto(path)
  await expect(page.getByRole('heading', { name: /^(Month by month|Year by year)$/ })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
}

const shot = (page, name) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/dt-${name}.png` })

/** Nothing scrolls, and nothing reaches past the card it is in. */
async function fits(page) {
  const { scrolls, past } = await page.evaluate(() => {
    const over = (el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth
    const outside = [...document.querySelectorAll('.ik-card, .ik-head')].flatMap((card) => {
      const box = card.getBoundingClientRect()
      return [...card.querySelectorAll('button, h1, h2, p, b, span:not(.sr-only)')]
        .filter((el) => el.getClientRects().length)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1 })
        .map((el) => el.textContent.trim())
    })
    return { scrolls: [document.scrollingElement, document.querySelector('.ik-stage')].some(over), past: outside }
  })
  expect(scrolls).toBe(false)
  expect(past).toEqual([])
}

const violations = async (page) => {
  const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

/** 99,999 sites, 999,999 villages, 31 provinces, nine reasons, long names. */
function largest(base) {
  const long = 'Sherkat Mohandesi Ertebatat Gostar Khavarmianeh'
  const grow = (value) => {
    if (Array.isArray(value)) return value.map(grow)
    if (value && typeof value === 'object') {
      if ('sites' in value) return { ...value, sites: value.sites * 15, villages: value.villages * 65 }
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, grow(v)]))
    }
    return value
  }
  const big = { sites: 99999, villages: 999999 }
  return {
    ...grow(base),
    totals: { on_air: big, dt_done: { sites: 88888, villages: 888888 }, pending: big, not_started: big, ongoing: big, problematic: big },
    pending: { ...grow(base.pending), contractors: Array.from({ length: 9 }, (_, i) => ({ id: i + 1, name: `${long} ${i}`, sites: 99999 - i, villages: 999999 - i })), categories: Array.from({ length: 9 }, (_, i) => ({ name: `${long} ${i}`, sites: 99999 - i, villages: 999999 - i })) },
    provinces: Array.from({ length: 31 }, (_, i) => ({ id: i + 1, name: i ? `Province ${i + 1}` : 'Chaharmahal and Bakhtiari' })),
    contractors: [{ id: 1, name: long }],
  }
}

const VIEWS = [
  { name: 'mtn' },
  { name: 'past', path: `${PATH}?year=1404` },
  { name: 'years', path: `${PATH}?year=all` },
  { name: 'contractor', user: CONTRACTOR },
  { name: 'largest', body: largest(dtxDashboard) },
  { name: 'largest-contractor', user: CONTRACTOR, body: largest(dtxContractor) },
]

for (const [width, height] of SCREENS) {
  test.describe(`Drive test dashboard ${width}×${height}`, () => {
    test.use({ viewport: { width, height } })
    for (const { name, ...view } of VIEWS) {
      test(`${name} fits one screen`, async ({ page }) => {
        const errors = []
        await open(page, { ...view, errors })
        await fits(page)
        await shot(page, `${name}-${width}x${height}`)
        for (const [of, tab] of [['gap', page.getByRole('tab', { name: 'Gap' })], ['ongoing', page.getByRole('tab', { name: /^Ongoing/ })]]) {
          if (!await tab.count()) continue
          await tab.click()
          await page.waitForTimeout(100)
          await fits(page)
          await shot(page, `${name}-${of}-${width}x${height}`)
        }
        expect(errors).toEqual([])
      })
    }
  })
}

test.describe('Drive test dashboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('every filter set still fits the smallest screen, and the x resets them', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await open(page, { path: `${PATH}?year=1404` })
    await page.getByRole('button', { name: /^Filters/ }).click()
    const menu = page.getByRole('dialog', { name: 'Filters' })
    for (const [field, option] of [['Contractor', 'Zagros Netco'], ['Province', 'Sistan & Baluchestan']]) {
      await menu.getByRole('button', { name: new RegExp(`^${field}:`) }).click()
      await menu.getByRole('button', { name: option }).click()
    }
    await menu.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('button', { name: 'Filters: 1404, Zagros Netco, Sistan & Baluchestan' })).toBeVisible()
    await fits(page)
    await shot(page, 'filters-1280')
    await page.getByRole('button', { name: 'Reset the filters' }).click()
    await expect(page).toHaveURL(/\/reports\/drive-test$/)
    await expect(page.getByRole('button', { name: 'Filters: 1405' })).toBeVisible()
  })

  test('a total opens the details, the Excel file holds them, and Esc returns', async ({ page }) => {
    await open(page)
    const total = page.getByTestId('total-pending')
    await total.click()
    await page.getByRole('dialog', { name: 'Pending' }).getByRole('button', { name: /^Ongoing/ }).click()
    const panel = page.getByRole('dialog', { name: 'Ongoing' })
    await expect(panel.getByRole('navigation', { name: 'Path' })).toHaveText('Pending')
    await expect(panel.getByRole('link', { name: 'Open site list' })).toHaveAttribute('href', '/drive-test/sites?bucket=ongoing')
    await shot(page, 'details')
    const asked = page.waitForRequest((r) => r.url().includes('/dashboard/drill/export'))
    await panel.getByRole('button', { name: 'Export' }).click()
    const query = new URL((await asked).url()).searchParams
    expect([query.get('root'), query.getAll('f')]).toEqual(['pending', ['state:og']])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(total).toBeFocused()
  })

  test('the filters, the months and the search work by keyboard', async ({ page }) => {
    await open(page)
    const filters = page.getByRole('button', { name: /^Filters/ })
    await filters.focus()
    await page.keyboard.press('Enter')
    const year = page.getByRole('button', { name: /^Year:/ })
    await year.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: '1404', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/year=1404/)
    await expect(year).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(filters).toBeFocused()
    await page.getByRole('button', { name: 'Reset the filters' }).click()

    await page.getByRole('button', { name: /^Azar 1405\./ }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('button', { name: /^Aban 1405\./ })).toBeFocused()
    await expect(page.getByRole('region', { name: 'Status of Aban 1405' })).toBeVisible()
    await expect(page.locator('.ik-tip')).toContainText('Drive-tested')

    const search = page.getByRole('combobox', { name: 'Search sites, villages, provinces and pages' })
    await page.keyboard.press('Control+k')
    await expect(search).toBeFocused()
    await page.keyboard.press('Escape')
    await page.getByText('Reason', { exact: true }).click()
    await page.keyboard.press('/')
    await expect(search).toBeFocused()
  })

  test('the search is in sight, and a click on its icon starts it', async ({ page }) => {
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 800 })
      await open(page, { path: `${PATH}?year=1404` })
      const field = page.locator('.uep-search')
      expect((await field.boundingBox()).width).toBeGreaterThan(110)
      await field.click({ position: { x: 16, y: 20 } })
      await page.keyboard.type('w4')
      await expect(page.getByRole('option', { name: /^W4-1021/ })).toBeVisible()
      await page.unrouteAll({ behavior: 'ignoreErrors' })
    }
  })

  test('has no accessibility violation in any state', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const { name, ...view } of VIEWS.slice(0, 4)) {
      await page.goto('about:blank')
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await open(page, view)
      expect(await violations(page), name).toEqual([])
    }
    await page.getByRole('button', { name: /^Filters/ }).click()
    expect(await violations(page), 'the filters').toEqual([])
    await page.keyboard.press('Escape')
    await page.getByRole('tab', { name: /^Ongoing/ }).click()
    expect(await violations(page), 'the other tab').toEqual([])
    await page.getByTestId('total-pending').click()
    await expect(page.getByText('By province')).toBeVisible()
    expect(await violations(page), 'the details').toEqual([])
  })

  test('loads, fails and is empty without a violation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page)
    let answer
    await page.route(DASHBOARD, (route) => new Promise((done) => { answer = (reply) => done(route.fulfill(reply)) }))
    await page.goto(PATH)
    await expect(page.getByText('Loading the dashboard')).toBeAttached()
    expect(await violations(page), 'loading').toEqual([])
    await shot(page, 'loading')
    await expect.poll(() => typeof answer).toBe('function')
    await answer({ status: 500, contentType: 'application/json', body: '{}' })
    await expect(page.getByRole('alert')).toContainText('The dashboard did not load')
    expect(await violations(page), 'failed').toEqual([])
    await shot(page, 'failed')

    const zero = (value) => (typeof value === 'number' ? 0 : Array.isArray(value) ? value.map(zero)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, zero(v)])) : value)
    await page.unroute(DASHBOARD)
    await serve(page, (url) => {
      const data = dtxFor(url)
      return {
        ...data, totals: zero(data.totals), pending: { ...zero(data.pending), categories: [], contractors: [] },
        periods: data.periods.map((p) => ({ ...zero(p), year: p.year, month: p.month, plan: null, basket: null })),
      }
    })
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByText('No problematic sites')).toBeVisible()
    await expect(page.getByTestId('total-pending')).toContainText('0 sites')
    await fits(page)
    expect(await violations(page), 'empty').toEqual([])
    await shot(page, 'empty')
  })

  test('nothing moves under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page)
    await page.goto(PATH)
    await expect(page.getByRole('heading', { name: 'Month by month' })).toBeVisible()
    const moving = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.target?.closest('.ik-page, .ik-side')).length)
    expect(moving).toBe(0)
  })

  test('is light only, and so is the site list it opens', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('uep-theme', 'dark'))
    await open(page)
    await expect(page.locator('body')).toHaveClass(/light/)
    await page.getByTestId('total-dtdone').click()
    await page.getByRole('dialog').getByRole('link', { name: 'Open site list' }).click()
    await expect(page).toHaveURL(/\/drive-test\/sites/)
    await expect(page.locator('body')).toHaveClass(/light/)
  })
})
