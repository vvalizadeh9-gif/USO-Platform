// Insights > Ranking (UEP-79): every state fits one screen from 1280x585 to
// 2560x1440 with the real group sizes, no name is cut and no line leaves its
// column, a longer league scrolls inside the card, and the page works by
// keyboard alone, is still under reduced motion, and carries no accessibility
// violation. Set SCREENSHOTS=<dir> to capture.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'
import { board, longBoard, person } from './rankingFixtures.js'

const RANKING = '/reports/ranking'
const VIEWS = [
  { name: 'contractors', path: RANKING },
  { name: 'coordinators', path: `${RANKING}?league=coordinator&work=both` },
  { name: 'managers-month', path: `${RANKING}?league=regional_manager&work=cra&span=month&year=1405&month=2` },
]
const SCREENS = [[1280, 585], [1280, 720], [1366, 768], [1536, 730], [1920, 1080], [2560, 1440]]

async function open(page, path = RANKING, { errors = [], answer = board } = {}) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, PM)
  await page.route('**/api/v1/kpi/ranking/grade**', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('.xlsx')) return route.fulfill({ contentType: 'application/octet-stream', body: 'x' })
    return route.fulfill({ json: (url.pathname.endsWith('/person') ? person : answer)(url) })
  })
  await page.goto(path)
  await expect(page.locator('.rank-sheet, .rank-empty')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
}

const shot = (page, name) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/ranking-${name}.png` })
const people = (page) => page.getByRole('button', { name: /Open details/ })

/** Nothing scrolls, nothing reaches past the sheet, no word is cut, and the
 * values stand on their own row. */
async function fits(page) {
  const found = await page.evaluate(() => {
    const words = (el) => el.textContent.trim() || el.className
    const over = (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    const box = (el) => el.getBoundingClientRect()
    const sheet = box(document.querySelector('.rank-sheet'))
    const all = (sel) => [...document.querySelectorAll(sel)]
    const titles = all('.rank-titles .rank-weave > div')
    return {
      scrolls: [document.scrollingElement, ...all('.ik-stage, .rank-scroll')].filter(over).map((el) => el.className || el.tagName),
      cut: all('.rank-who, .ik-field span, .rank-change, .rank-titles .rank-weave > div').filter(over).map(words),
      past: all('.rank-name, .rank-name em, .rank-values span, .rank-titles :is(h2, p)')
        .filter((el) => { const r = box(el); return r.right > sheet.right || r.left < sheet.left || r.bottom > sheet.bottom }).map(words),
      touching: all('.rank-rows').flatMap((rows) => [...rows.querySelectorAll('.rank-names')])
        .filter((names, i) => { const t = box(titles[i * 2]); const r = box(names); return i ? r.left < t.right : r.right > t.left }).map(words),
      head: all('.ik-head').flatMap((head) => [...head.querySelectorAll('button, h1')].filter((el) => box(el).right > box(head).right + 1)).map(words),
    }
  })
  expect(found).toEqual({ scrolls: [], cut: [], past: [], touching: [], head: [] })
}

const violations = async (page) => {
  const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

for (const [width, height] of SCREENS) {
  test.describe(`Ranking ${width}×${height}`, () => {
    test.use({ viewport: { width, height } })
    for (const { name, path } of VIEWS) {
      test(`${name} fits one screen`, async ({ page }) => {
        const errors = []
        await open(page, path, { errors })
        await fits(page)
        await shot(page, `${name}-${width}x${height}`)
        expect(errors).toEqual([])
      })
    }

    test('a long league scrolls inside the card, under its titles', async ({ page }) => {
      await open(page, `${RANKING}?league=coordinator`, { answer: longBoard })
      await people(page).last().scrollIntoViewIfNeeded()
      await expect(people(page).last()).toBeInViewport()
      await expect(page.getByRole('heading', { name: 'Percentage' })).toBeInViewport()
      const still = await page.evaluate(() => [document.scrollingElement, document.querySelector('.ik-stage')].every((el) => el.scrollHeight <= el.clientHeight))
      expect(still).toBe(true)
      await shot(page, `long-${width}x${height}`)
    })
  })
}

test.describe('Ranking', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('works by keyboard: light a person, open the panel, and come back', async ({ page }) => {
    await open(page)
    const row = people(page).filter({ hasText: 'Kavir Towers' })
    await row.focus()
    await expect(page.locator('.rank-values.is-lit')).toContainText('40%')
    await page.keyboard.press('Enter')
    const panel = page.getByRole('dialog', { name: 'Kavir Towers' })
    await expect(panel).toContainText('48 more sites tested would bring grade C.')
    await expect(panel.getByText('East Azerbaijan')).toBeVisible()
    await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    await shot(page, 'person')
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(row).toBeFocused()
  })

  test('a line opens the person it belongs to', async ({ page }) => {
    await open(page)
    const at = await page.locator('.rank-line .rank-hit').nth(4).evaluate((path) => {
      const p = path.getPointAtLength(path.getTotalLength() / 4)
      const { x, y } = new DOMPoint(p.x, p.y).matrixTransform(path.getScreenCTM())
      return { x, y }
    })
    await page.mouse.click(at.x, at.y)
    await expect(page.getByRole('dialog', { name: 'Novin Rasa' })).toBeVisible()
  })

  test('an old link opens the nearest view, and the cross clears it', async ({ page }) => {
    await open(page, `${RANKING}?tech=ict&month=0&by=qty`)
    await expect(page.getByText('of the plan by today')).toBeVisible()
    await page.getByRole('button', { name: 'Clear the filters' }).click()
    await expect(page).toHaveURL(/\/reports\/ranking$/)
    await expect(page.getByText('of assigned sites')).toBeVisible()
  })

  test('has no accessibility violation in any state', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const path of [...VIEWS.map((v) => v.path), `${RANKING}?year=1405&month=5`]) {
      await page.goto('about:blank')
      await open(page, path)
      expect(await violations(page)).toEqual([])
    }
    await shot(page, 'empty')
    await open(page)
    await people(page).first().click()
    await expect(page.getByText('East Azerbaijan')).toBeVisible()
    expect(await violations(page)).toEqual([])
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'How the grade works' }).click()
    await shot(page, 'guide')
    expect(await violations(page)).toEqual([])
  })

  test('nothing moves under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await page.getByRole('button', { name: 'Coordinators' }).click()
    const moving = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.target?.closest('.ik-page, .ik-side')).length)
    expect(moving).toBe(0)
  })

  for (const width of [390, 360]) {
    test(`on a ${width}px phone only the card scrolls sideways`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await open(page)
      const wide = await page.evaluate(() => [document.scrollingElement, document.querySelector('.ik-stage')].map((el) => el.scrollWidth - el.clientWidth))
      expect(wide).toEqual([0, 0])
      await shot(page, `phone-${width}`)
    })
  }
})
