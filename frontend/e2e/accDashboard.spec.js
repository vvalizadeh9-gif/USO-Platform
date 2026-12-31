// The Acceptance dashboard (UEP-46, redesigned in UEP-123): every view fits
// one screen from 1280x720 to 2560x1440 with nothing cut off and no console
// error, works by keyboard alone, is still under reduced motion, and carries
// no accessibility violation. Set SCREENSHOTS=<dir> to capture.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'
import { CONTRACTOR } from './fixtures.js'
import { accxDashboard } from './accxFixtures.js'

const VIEWS = [
  { name: 'both', path: '/reports/acceptance' },
  { name: 'ICT', path: '/reports/acceptance?tab=ict' },
  { name: 'CRA', path: '/reports/acceptance?tab=cra' },
]
const SCREENS = [[1280, 720], [1366, 650], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440]]

async function open(page, path = VIEWS[0].path, { errors = [], user, body } = {}) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, user)
  if (body) await page.route(/\/api\/v1\/acceptance\/dashboard(\?|$)/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }))
  await page.goto(path)
  await expect(page.getByRole('heading', { name: /^(Month by month|Year by year)$/ })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
}

const shot = (page, name) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/acc-${name}.png` })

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

/** Eight times the country, 96,000 villages, and long names. */
function largest() {
  const long = 'Sherkat Mohandesi Ertebatat Gostar Khavarmianeh'
  const grow = (value) => {
    if (Array.isArray(value)) return value.map(grow)
    if (value && typeof value === 'object') {
      if ('villages' in value) return { ...value, ...(value.label && { label: `${long} ${value.label}` }), villages: value.villages * 8, sites: value.sites * 8 }
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, grow(v)]))
    }
    return value
  }
  return { ...grow(accxDashboard), contractors: [{ id: 1, name: long }] }
}

const CASES = [
  ...VIEWS,
  { name: 'past', path: '/reports/acceptance?year=1404', body: { ...accxDashboard, year: 1404, status_today_only: true } },
  { name: 'years', path: '/reports/acceptance?tab=cra&year=all' },
  { name: 'contractor', path: '/reports/acceptance?tab=ict', user: CONTRACTOR },
  { name: 'largest', path: '/reports/acceptance', body: largest() },
  { name: 'largest-cra', path: '/reports/acceptance?tab=cra', body: largest() },
]

for (const [width, height] of SCREENS) {
  test.describe(`Acceptance dashboard ${width}×${height}`, () => {
    test.use({ viewport: { width, height } })
    for (const { name, path, ...view } of CASES) {
      test(`${name} fits one screen`, async ({ page }) => {
        const errors = []
        await open(page, path, { errors, ...view })
        await fits(page)
        await shot(page, `${name}-${width}x${height}`)
        const waiting = page.getByRole('tab', { name: /^No answer yet/ })
        if (await waiting.count()) {
          await waiting.click()
          await page.waitForTimeout(100)
          await fits(page)
          await shot(page, `${name}-waiting-${width}x${height}`)
        }
        expect(errors).toEqual([])
      })
    }
  })
}

test.describe('Acceptance dashboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('all years and changed filters still fit the smallest screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await open(page, '/reports/acceptance?tab=ict&year=all')
    await page.getByRole('button', { name: /^Filters/ }).click()
    const menu = page.getByRole('dialog', { name: 'Filters' })
    for (const [field, option] of [['Contractor', 'Zagros Netco'], ['Province', 'Sistan & Baluchestan']]) {
      await menu.getByRole('button', { name: new RegExp(`^${field}:`) }).click()
      await menu.getByRole('button', { name: option }).click()
    }
    await menu.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('button', { name: 'Reset the filters' })).toBeVisible()
    await fits(page)
  })

  test('a total opens the details, the village list and the Excel file; Esc returns', async ({ page }) => {
    await open(page)
    const total = page.getByTestId('total-remaining')
    await total.click()
    const panel = page.getByRole('dialog', { name: 'Remaining' })
    await panel.getByRole('button', { name: /^No answer from either/ }).click()
    await expect(page.getByRole('dialog', { name: 'No answer from either' })).toBeVisible()
    await shot(page, 'details')

    const asked = page.waitForRequest((r) => r.url().includes('/acceptance/dashboard/export'))
    const saved = page.waitForEvent('download')
    await page.getByRole('dialog').getByRole('button', { name: 'Export' }).click()
    const query = new URL((await asked).url()).searchParams
    expect([query.get('root'), query.getAll('f')]).toEqual(['remaining', ['sub:w_both']])
    expect((await saved).suggestedFilename()).toBe('UEP_acceptance-villages.xlsx')

    await page.getByRole('button', { name: 'Open village list' }).click()
    const list = page.getByRole('list', { name: 'Villages' })
    await expect(list.getByRole('listitem')).toHaveCount(100)
    await page.getByRole('button', { name: 'Show more, 130 left' }).click()
    await expect(list.getByRole('listitem')).toHaveCount(200)

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(total).toBeFocused()
  })

  test('the filters and the months work by keyboard', async ({ page }) => {
    await open(page)
    const filters = page.getByRole('button', { name: /^Filters/ })
    await filters.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: /^Year:/ }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: '1404' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/year=1404/)
    await page.keyboard.press('Escape')
    await expect(filters).toBeFocused()

    const azar = page.getByRole('button', { name: /^Azar 1405\./ })
    await azar.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('button', { name: /^Aban 1405\./ })).toBeFocused()
    await expect(page.getByRole('region', { name: 'Status of Aban 1405' })).toBeVisible()
  })

  test('has no accessibility violation, on the page, in a list and in the details', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const view of VIEWS) {
      await page.goto('about:blank')
      await open(page, view.path)
      expect(await violations(page)).toEqual([])
    }
    await page.getByRole('button', { name: /^Filters/ }).click()
    expect(await violations(page)).toEqual([])
    await page.keyboard.press('Escape')
    await page.getByTestId('total-accepted').click()
    await expect(page.getByText('By CRA region')).toBeVisible()
    expect(await violations(page)).toEqual([])
  })

  test('nothing moves under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page)
    await page.goto('/reports/acceptance')
    await expect(page.getByRole('heading', { name: 'Month by month' })).toBeVisible()
    const moving = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.target?.closest('.ik-page, .ik-side')).length)
    expect(moving).toBe(0)
  })

  test('a contractor reads its own name and may choose a place', async ({ page }) => {
    await open(page, VIEWS[0].path, { user: CONTRACTOR })
    await expect(page.getByRole('status', { name: 'Contractor' })).toHaveText('Kavir Towers')
    await page.getByRole('button', { name: /^Filters/ }).click()
    await expect(page.getByRole('button', { name: /^Contractor:/ })).toHaveCount(0)
    await page.getByRole('button', { name: /^CRA region:/ }).click()
    await page.getByRole('button', { name: 'South East' }).click()
    await expect(page.getByRole('button', { name: 'Filters: 1405, South East' })).toBeVisible()
    await shot(page, 'filters')
  })
})
