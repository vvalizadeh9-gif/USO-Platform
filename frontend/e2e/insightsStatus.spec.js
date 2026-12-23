// Insights > Status (UEP-48, redesigned in UEP-76): every view fits one
// screen from 1280x720 to 2560x1440 with nothing cut off and no console
// error, works by keyboard alone, is still under reduced motion, and carries
// no accessibility violation. Set SCREENSHOTS=<dir> to capture.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { CONTRACTOR, PM } from './fixtures.js'
import { signIn } from './mockApi.js'
import { coordinatorLenses, staffLenses } from './statusFixtures.js'

const COORDINATOR = { id: 3, username: 'coord', full_name: 'Sara Karimi', role: { name: 'Coordinator' }, must_change_password: false }
const WHY = '/reports/status'
const HOLDERS = '/reports/status?tab=holders'
const NATIONAL = '/reports/status?tab=national'
const VIEWS = [
  { name: 'why', path: WHY, ready: 'Drive test not done' },
  { name: 'holders', path: HOLDERS, ready: 'Not done yet' },
  { name: 'national', path: NATIONAL, ready: 'Against national' },
]
const SCREENS = [[1280, 720], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440]]

async function open(page, path = WHY, { errors = [], user = PM, lenses = staffLenses, ready = VIEWS.find((v) => v.path === path)?.ready ?? 'Drive test not done' } = {}) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, user)
  await page.route('**/api/v1/kpi/lenses', (route) => route.fulfill({ json: lenses }))
  await page.goto(path)
  await expect(page.getByRole('heading', { name: ready })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
}

const shot = (page, name) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/status-${name}.png` })

/** The page does not scroll, and nothing reaches past the card it is in. The
 * rows of Who holds it are the one list that scrolls inside its card. */
async function fits(page) {
  const { scrolls, past } = await page.evaluate(() => {
    const over = (el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth
    const outside = [...document.querySelectorAll('.ik-card, .ik-total, .ik-head')].flatMap((card) => {
      const box = card.getBoundingClientRect()
      return [...card.querySelectorAll('button, h1, h2, h3, p, b, small, li, span:not(.sr-only)')]
        .filter((el) => !el.closest('.ik-share, .ik-table tbody') && el.getClientRects().length)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1 })
        .map((el) => el.textContent.trim())
    })
    const still = [document.scrollingElement, ...document.querySelectorAll('.ik-stage, .st-ranks')]
    return { scrolls: still.filter(over).map((el) => el.className || el.tagName), past: outside }
  })
  expect(scrolls).toEqual([])
  expect(past).toEqual([])
}

const violations = async (page) => {
  const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

for (const [width, height] of SCREENS) {
  test.describe(`Status ${width}×${height}`, () => {
    test.use({ viewport: { width, height } })
    for (const view of VIEWS) {
      test(`${view.name} fits one screen`, async ({ page }) => {
        const errors = []
        await open(page, view.path, { errors })
        await fits(page)
        await shot(page, `${view.name}-${width}`)
        expect(errors).toEqual([])
      })
    }

    test('a contractor and a chosen member fit too', async ({ page }) => {
      await open(page, WHY, { user: CONTRACTOR })
      await fits(page)
      await shot(page, `contractor-${width}`)
      await page.goto('about:blank')
      await open(page, `${WHY}?scope=province:${encodeURIComponent('کهگیلویه و بویراحمد')}`)
      await expect(page.getByRole('button', { name: 'Province: Kohgiluyeh & Boyer-Ahmad' })).toBeVisible()
      await fits(page)
    })
  })
}

test.describe('Status', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a kind opens the list of its members, by keyboard; the cross goes back to the country', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Look at: Whole country' }).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.type('prov')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox', { name: 'Province' })).toBeFocused()
    await expect(page).not.toHaveURL(/scope=/)
    await page.keyboard.type('ker')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/scope=province/)
    await expect(page.getByRole('button', { name: 'Province: Kerman', exact: true })).toBeFocused()
    await page.getByRole('button', { name: 'Back to the whole country' }).click()
    await expect(page).not.toHaveURL(/scope=/)
    await expect(page.getByRole('button', { name: 'Look at: Whole country' })).toBeVisible()
  })

  test('a reason filters its own card, and the arrow opens the panel for it', async ({ page }) => {
    await open(page)
    const card = page.getByRole('region', { name: 'Drive test not done' })
    await card.getByRole('button', { name: /^Others/ }).click()
    await expect(card.getByRole('button', { name: 'Others, show every reason again' })).toBeVisible()
    await shot(page, 'others')
    const see = card.getByRole('button', { name: 'See who holds Drive test: Others' })
    await see.click()
    const panel = page.getByRole('dialog', { name: 'Drive test: Others' })
    await expect(panel.getByText('By contractor')).toBeVisible()
    await shot(page, 'panel')
    await panel.getByRole('button', { name: /^Kavir Towers/ }).click()
    await expect(page.getByRole('dialog', { name: 'Kavir Towers' })).toBeVisible()

    const asked = page.waitForRequest((r) => r.url().includes('/kpi/status/panel/villages.xlsx'))
    await page.getByRole('dialog').getByRole('button', { name: 'Export' }).click()
    const filters = new URL((await asked).url()).searchParams.getAll('f')
    expect(filters).toEqual(['col:dt', 'reason:Ongoing (from CPM)', 'reason:Waiting for re-check', 'reason:Handed back', 'reason:Permit', 'reason:Waiting for review', 'reason:Access road', 'contractor:Kavir Towers'])
    await page.getByRole('button', { name: 'Open village list' }).click()
    await expect(page.getByRole('list', { name: 'Villages' }).getByText('No village ID')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(see).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(card.getByRole('button', { name: /show every reason again/ })).toHaveCount(0)
  })

  test('the table sorts, opens a province, and keeps its titles and total in view', async ({ page }) => {
    await open(page, HOLDERS)
    await page.getByRole('columnheader', { name: /^Province/ }).getByRole('button').click()
    await expect(page.getByRole('row').nth(1)).toContainText('Alborz')
    await page.getByRole('button', { name: /^Alborz/, expanded: false }).click()
    await expect(page.getByRole('row').nth(2)).toContainText('Arvand Tel')
    await shot(page, 'unfolded')
    await page.locator('.ik-table').evaluate((el) => { el.scrollTop = el.scrollHeight })
    await expect(page.getByRole('columnheader', { name: /^ICT/ })).toBeInViewport()
    await expect(page.getByRole('rowheader', { name: 'Total' })).toBeInViewport()
    await page.getByRole('button', { name: /^Yazd, CRA not approved/ }).click()
    await expect(page.getByRole('dialog', { name: 'Yazd: CRA not approved' })).toBeVisible()
  })

  test('a row of Against national opens why the rest is not done there', async ({ page }) => {
    await open(page, `${NATIONAL}&measure=ict`, { ready: 'Against national' })
    await expect(page.getByRole('button', { name: 'Measure: ICT approved' })).toBeVisible()
    await page.getByRole('button', { name: /^Fars: / }).click()
    await expect(page.getByRole('button', { name: 'Why not done' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: 'Province: Fars' })).toBeVisible()
  })

  test('has no accessibility violation, on every view, in a list and in the panel', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const view of VIEWS) {
      await page.goto('about:blank')
      await open(page, view.path)
      expect(await violations(page)).toEqual([])
    }
    await page.getByRole('button', { name: /^Measure:/ }).click()
    expect(await violations(page)).toEqual([])
    await page.keyboard.press('Escape')
    await page.getByTestId('total-ict_approved').click()
    await expect(page.getByText('By contractor')).toBeVisible()
    expect(await violations(page)).toEqual([])
  })

  test('nothing moves under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page)
    await page.goto(HOLDERS)
    await expect(page.getByRole('rowheader', { name: 'Total' })).toBeVisible()
    const moving = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.target?.closest('.ik-page, .ik-side')).length)
    expect(moving).toBe(0)
  })

  test('a contractor reads its own name and is compared with nobody', async ({ page }) => {
    await open(page, NATIONAL, { user: CONTRACTOR, ready: 'Your provinces' })
    await expect(page.getByRole('status', { name: 'Contractor' })).toHaveText('Kavir Towers')
    await expect(page.getByText('Assigned to you')).toBeVisible()
    await expect(page.locator('.ik-stage')).not.toContainText(/national/i)
    await fits(page)
    await shot(page, 'contractor-provinces')
    expect(await violations(page)).toEqual([])
  })

  test('a coordinator may narrow to one contractor in the area', async ({ page }) => {
    await open(page, WHY, { user: COORDINATOR, lenses: coordinatorLenses })
    await page.getByRole('button', { name: 'Contractor working there: My area' }).click()
    await page.getByRole('option', { name: 'Zagros Netco' }).click()
    await expect(page).toHaveURL(/scope=contractor(:|%3A)Zagros/)
    await page.getByRole('button', { name: 'Back to my area' }).click()
    await expect(page).not.toHaveURL(/scope=/)
  })

  for (const view of VIEWS) {
    test(`${view.name} stacks on a phone without scrolling sideways`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await open(page, view.path)
      const wide = await page.evaluate(() => [document.scrollingElement, document.querySelector('.ik-stage')].map((el) => el.scrollWidth - el.clientWidth))
      expect(wide).toEqual([0, 0])
      await shot(page, `phone-${view.name}`)
    })
  }
})
