// Insights > Activity (Daybook until UEP-78): every state fits one screen from
// 1280x585 to 2560x1440 with no name cut and no console error, works by
// keyboard alone, is still under reduced motion, and carries no accessibility
// violation. Set SCREENSHOTS=<dir> to capture.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { feed, feedNew, summary } from './activityFixtures.js'
import { CONTRACTOR, PM } from './fixtures.js'
import { signIn } from './mockApi.js'

const ACTIVITY = '/reports/activity'
const PROVINCES = `${ACTIVITY}?period=month&lens=province`
const VIEWS = [
  { name: 'day', path: ACTIVITY },
  { name: 'month-provinces', path: PROVINCES },
  { name: 'filtered', path: `${ACTIVITY}?period=week&type=ict&contractor=Kavir+Towers` },
  { name: 'empty', path: `${ACTIVITY}?from=2026-11-27` },
  { name: 'contractor', path: `${ACTIVITY}?period=week`, user: CONTRACTOR },
]
const SCREENS = [[1280, 585], [1280, 720], [1366, 768], [1536, 730], [1920, 1080], [2560, 1440]]
const ANSWERS = { summary, feed, new: feedNew }

async function open(page, path = ACTIVITY, { errors = [], user = PM } = {}) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, user)
  await page.route('**/api/v1/kpi/daybook/**', (route) => {
    const url = new URL(route.request().url())
    if (user === CONTRACTOR) url.searchParams.set('own', '1')
    const answer = ANSWERS[url.pathname.split('/').pop()]
    return answer ? route.fulfill({ json: answer(url) }) : route.fulfill({ contentType: 'application/octet-stream', body: 'x' })
  })
  await page.goto(path)
  await expect(page.getByTestId('total-dt')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Activities, scrolls' })).toHaveAttribute('aria-busy', 'false')
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
}

const shot = (page, name) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/activity-${name}.png` })
const list = (page) => page.getByRole('region', { name: 'Activity list' })

/** The page does not scroll, nothing reaches past its card, and no name of
 * the table or number of a card is cut. The rows and the list scroll inside. */
async function fits(page) {
  const found = await page.evaluate(() => {
    const words = (el) => el.textContent.trim() || el.className
    const over = (el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth
    const outside = [...document.querySelectorAll('.ik-card, .ik-total, .ik-head')].flatMap((card) => {
      const box = card.getBoundingClientRect()
      return [...card.querySelectorAll('button, h1, h2, h3, p, b, small, output, span:not(.sr-only)')]
        .filter((el) => !el.closest('.ik-table tbody, .act-scroll') && el.getClientRects().length)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1 })
    })
    return {
      scrolls: [document.scrollingElement, document.querySelector('.ik-stage')].filter(over).map((el) => el.className || el.tagName),
      past: outside.map(words),
      cut: [...document.querySelectorAll('.act-name, .act-what, .act-when output, .ik-table thead button, .ik-table .ik-held b')]
        .filter((el) => over(el)).map(words),
      sideways: [...document.querySelectorAll('.ik-table, .act-scroll')].filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.className),
    }
  })
  expect(found).toEqual({ scrolls: [], past: [], cut: [], sideways: [] })
}

const violations = async (page) => {
  const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

for (const [width, height] of SCREENS) {
  test.describe(`Activity ${width}×${height}`, () => {
    test.use({ viewport: { width, height } })
    for (const { name, path, user } of VIEWS) {
      test(`${name} fits one screen`, async ({ page }) => {
        const errors = []
        await open(page, path, { errors, user })
        await fits(page)
        await shot(page, `${name}-${width}x${height}`)
        expect(errors).toEqual([])
      })
    }
  })
}

test.describe('Activity', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('an old Daybook link opens the nearest view', async ({ page }) => {
    await open(page, '/reports/daybook?period=custom&from=2026-11-01&to=2026-11-20&lens=region&region=Fars')
    await expect(page).toHaveURL(/\/reports\/activity\?/)
    await expect(page.getByRole('button', { name: 'Month', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('group', { name: 'Group by' }).getByRole('button', { name: 'Contractor' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('a number filters the list by keyboard, and Escape shows everything again', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: /^Kavir Towers, ICT approved/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/type=ict&contractor=Kavir(\+|%20)Towers/)
    await expect(list(page).getByRole('button', { name: 'Kavir Towers: ICT approved. Show everything' })).toBeVisible()
    await expect(list(page).getByText('ICT rejected').first()).toBeVisible()
    await expect(page.getByTestId('total-dt')).toContainText('10 sites')
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/reports\/activity$/)
  })

  test('the table sorts, and keeps its titles and total in view', async ({ page }) => {
    await open(page, PROVINCES)
    await page.getByRole('columnheader', { name: /^Province/ }).getByRole('button').click()
    await expect(page.getByRole('row').nth(1)).toContainText('Alborz')
    await page.locator('.ik-table').evaluate((el) => { el.scrollTop = el.scrollHeight })
    await expect(page.getByRole('rowheader', { name: 'No province' })).toBeInViewport()
    await expect(page.getByRole('columnheader', { name: /^Drive-tested/ })).toBeInViewport()
    await expect(page.getByRole('rowheader', { name: 'Total' })).toBeInViewport()
  })

  test('the list brings older work, and a filing opens in place', async ({ page }) => {
    await open(page)
    await expect(list(page).getByRole('listitem')).toHaveCount(30)
    await list(page).getByRole('button', { name: 'Show more' }).click()
    await expect(list(page).getByRole('listitem')).toHaveCount(48)
    await list(page).getByRole('button', { name: /18 villages/ }).first().click()
    await expect(list(page).getByText(/^Letter 1405\//)).toBeVisible()
    await expect(list(page).getByRole('link', { name: 'No village ID' })).toBeVisible()
    await shot(page, 'unfolded')
  })

  test('new work is counted, and shown when asked for', async ({ page }) => {
    await open(page)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    const news = list(page).getByRole('button', { name: '2 new, show' })
    await news.click()
    await expect(news).toHaveCount(0)
    await expect(list(page).getByRole('heading', { name: 'Activity list' })).toBeFocused()
  })

  test('has no accessibility violation in any state', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const { path, user } of VIEWS) {
      await page.goto('about:blank')
      await open(page, path, { user })
      expect(await violations(page)).toEqual([])
    }
    await list(page).getByRole('button', { name: /villages/ }).first().click()
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(list(page).getByRole('button', { name: '2 new, show' })).toBeVisible()
    expect(await violations(page)).toEqual([])
  })

  test('nothing moves under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await page.getByRole('button', { name: 'Week' }).click()
    const moving = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.target?.closest('.ik-page, .ik-side')).length)
    expect(moving).toBe(0)
  })

  test('stacks on a phone without scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    const wide = await page.evaluate(() => [document.scrollingElement, document.querySelector('.ik-stage')].map((el) => el.scrollWidth - el.clientWidth))
    expect(wide).toEqual([0, 0])
    await shot(page, 'phone')
  })
})
