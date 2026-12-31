// Explorer in a real browser (UEP-28, UEP-81).
//
// * From the list to a site, its letter, the history and back, for three roles.
// * Nothing but the tables scrolls, and no word is cut, at every desktop size.
// * What moved once does not move again; Pause and reduced motion stop it all.
// * axe (WCAG 2.2 AA, contrast included) finds nothing on the pages and panels.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const VIEWPORTS = [[1280, 720], [1366, 768], [1536, 730], [1920, 1080], [2560, 1440]]
const VIEWER = { id: 3, username: 'viewer', full_name: 'Programme Viewer', role: { name: 'Viewer' }, must_change_password: false }
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const ENTRANCES = 2600

const sites = (page) => page.getByRole('table', { name: 'Sites' })
const answers = (page) => page.getByRole('table', { name: 'Answers by village' })
const button = (page, name) => page.getByRole('button', { name })

async function openList(page, query = '', { bell = false } = {}) {
  await signIn(page)
  if (bell) await page.route('**/api/v1/me/notifications/feed*', (route) => route.fulfill({ json: { items: [], unread_count: 3, enabled: true } }))
  await page.goto(`/explorer${query}`)
  await expect(sites(page).getByRole('link').first()).toBeVisible()
}

async function openSite(page, id, query = '') {
  await signIn(page)
  await page.goto(`/explorer/sites/${id}${query}`)
  await expect(page.getByRole('heading', { level: 2, name: 'Journey' })).toBeVisible()
}

async function expectNoPageScroll(page) {
  const spare = await page.evaluate(() => {
    const el = document.scrollingElement
    return [el.scrollHeight - window.innerHeight, el.scrollWidth - window.innerWidth]
  })
  expect(Math.max(...spare)).toBeLessThanOrEqual(0)
}

/** Words that end in "…" outside the search field. */
const cutWords = (page) => page.evaluate(() =>
  [...document.querySelectorAll('.xp-page :is(b, small, bdi, h1, h2, h3, th, dd, span, a, button)')]
    .filter((el) => getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1)
    .map((el) => el.textContent))

/** The moving parts, by name: `running` ones only. */
const running = (page) => page.evaluate(() =>
  document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName))

const axe = (page, include) =>
  new AxeBuilder({ page }).include(include).withTags(TAGS).analyze()
    .then(({ violations }) => violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`))

for (const [role, user] of [['MTN', F.PM], ['Contractor', F.CONTRACTOR], ['Viewer', VIEWER]]) {
  test(`${role}: from the list to a site, its letter, the history, and back`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await signIn(page, user)
    await page.goto('/explorer?sort=stage')
    await expect(page.getByRole('complementary', { name: 'Side bar' })).toHaveCount(0)
    await expect(sites(page).getByRole('columnheader', { name: 'Drive test contractor' })).toHaveCount(role === 'Contractor' ? 0 : 1)
    const row = sites(page).getByRole('link', { name: 'W4003' })
    await row.click()
    await expect(page).toHaveURL(/\/explorer\/sites\/3$/)
    await expect(button(page, 'Next site')).toBeEnabled()

    await answers(page).getByRole('button', { name: /ICT letter 1405\/70/ }).click()
    const panel = page.getByRole('dialog')
    await expect(panel.getByRole('heading', { name: 'ICT letter 1405/70' })).toBeVisible()
    await button(panel, 'Attachment').click()
    await expect(panel.getByText('V10002').last()).toBeVisible()
    await button(panel, 'Close').click()

    await button(page, 'Site history').click()
    await expect(panel.getByRole('heading', { name: /^Health check, round/ })).toHaveCount(2)
    const letter = panel.getByRole('button', { name: /1405\/77/ })
    await letter.click()
    await expect(panel.getByText('and 4 villages of other sites')).toBeVisible()
    await button(panel, 'Back').click()
    await expect(letter).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)

    await page.getByRole('link', { name: 'Back to the list' }).click()
    await expect(page).toHaveURL(/\/explorer\?sort=stage$/)
    await expect(row).toBeFocused()
  })
}

for (const [width, height] of VIEWPORTS) {
  test(`fits ${width}×${height}: only the tables scroll, and no word is cut`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openList(page)
    await expectNoPageScroll(page)
    expect(await cutWords(page)).toEqual([])
    for (const id of [1, 3, 25, 98]) {
      await page.goto(`/explorer/sites/${id}`)
      await expect(page.getByRole('heading', { level: 2, name: 'Journey' })).toBeVisible()
      await expectNoPageScroll(page)
      await expect(page.getByRole('region', { name: 'Journey' })).toBeInViewport({ ratio: 0.999 })
      await expect.poll(() => cutWords(page)).toEqual([])
      const chipLines = () => page.locator('.xp-target .xp-chips').evaluate((el) => new Set([...el.children].map((c) => c.offsetTop)).size)
      await expect.poll(chipLines).toBeLessThanOrEqual(2)
      const last = answers(page).getByRole('row').last()
      await last.scrollIntoViewIfNeeded()
      await expect(last).toBeInViewport({ ratio: 0.9 })
    }
  })
}

test.describe('the top bar, with the bell', () => {
  for (const [width, height] of [[1280, 585], [1366, 768], [1536, 730], [1920, 945]]) {
    test(`nothing covers the filters at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openList(page, '?stage=assigned&late=true&q=W4', { bell: true })
      const boxes = await page.locator('.xp-count, .xp-filter-button, .xp-title .ik-clear, .xp-search, .xp-top > .uep-bell').evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map(({ left, right }) => ({ left, right })))
      expect(boxes).toHaveLength(5)
      for (const [i, box] of boxes.slice(1).entries()) expect(box.left).toBeGreaterThanOrEqual(boxes[i].right)
      await button(page, /^Filters/).click()
      await expect(page.getByRole('dialog', { name: 'Filters' })).toBeInViewport({ ratio: 1 })
    })
  }
})

test.describe('motion', () => {
  const ENTRANCE = /^(xp-(arrive|next|pop|unfold|side)|ik-(rise|word|drop|wipe|growx|fade))$/

  test('the entrance plays once: a filter does not play it again', async ({ page }) => {
    await openList(page)
    await page.waitForTimeout(ENTRANCES)
    expect((await running(page)).filter((name) => ENTRANCE.test(name))).toEqual([])
    await button(page, 'Filters').click()
    await page.getByRole('switch', { name: 'Late only' }).click()
    await expect(page).toHaveURL(/late=true/)
    expect((await running(page)).filter((name) => ENTRANCE.test(name))).toEqual([])
  })

  test('with reduced motion nothing moves', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openSite(page, 3)
    await expect.poll(() => running(page)).toEqual([])
    await button(page, 'Site history').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect.poll(() => running(page)).toEqual([])
  })
})

test.describe('accessibility', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the list, with villages open, a site ticked and a filter open', async ({ page }) => {
    await openList(page)
    await page.waitForTimeout(ENTRANCES)
    await button(page, /villages of W4002/).click()
    await page.getByRole('checkbox', { name: 'Select W4001' }).check()
    await page.waitForTimeout(500)
    expect(await axe(page, '.xp-page')).toEqual([])
    await button(page, 'Filters').click()
    await page.waitForTimeout(300)
    expect(await axe(page, '.xp-page')).toEqual([])
    await button(page, 'Province: All').click()
    await page.waitForTimeout(300)
    expect(await axe(page, '.xp-page')).toEqual([])
  })

  test('a site, a letter and the history', async ({ page }) => {
    await openSite(page, 3, '?village=V10002')
    await page.waitForTimeout(ENTRANCES)
    expect(await axe(page, '.xp-page')).toEqual([])
    await answers(page).getByRole('button', { name: /CRA letter CRA-9/ }).click()
    await page.waitForTimeout(600)
    expect(await axe(page, '.xp-panel')).toEqual([])
    await button(page.getByRole('dialog'), 'Close').click()
    await button(page, 'Site history').click()
    await page.waitForTimeout(1800)
    expect(await axe(page, '.xp-panel')).toEqual([])
  })
})
