// Insights > Contractors (UEP-100): four boxes of one size on each of three
// views, no page scroll, no accessibility violation, and who may open it.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const NAMES = ['پیشرو فن', 'آریا موج', 'رعد ارتباط', 'سپهر آزمون', 'کاوش نت', 'Novin Rasa', 'A contractor with a very long registered name Co.']
const IDS = NAMES.map((_, i) => i + 1)

function sample() {
  const rows = (step) => IDS.map((id, i) => {
    const total = 120 + i * 37
    const done = Math.round(total * (0.9 - ((i * 7 + step) % 5) * 0.11))
    const waiting = total - done
    const late = Math.round(waiting * 0.4)
    return {
      id, total, done, rejected: step === 1 ? i + 2 : 0, days: 20 + step * 18 + ((i * 11) % 29),
      waiting, late, undated: 1, bands: [waiting - late - 3, 3, late - 2, 2],
      oldest: Array.from({ length: 12 }, (_, n) => ({ days: 160 - n * 11, work_item_id: n + 1, site_code: `KR${1000 + n}`, village: step ? 'گلزار' : null })),
    }
  })
  const keys = ['dt', 'ict', 'cra', 'both']
  const months = Array.from({ length: 12 }, (_, i) => ({ year: i < 2 ? 1404 : 1405, month: i < 2 ? 11 + i : i - 1, recorded: { dt: true, ict: i > 6, cra: i > 6, both: i > 6 } }))
  return {
    late_after: 30,
    contractors: IDS.map((id) => ({ id, name: NAMES[id - 1] })),
    steps: Object.fromEntries(keys.map((k, step) => [k, { days: 30 + step * 18, rows: rows(step) }])),
    months,
    monthly: Object.fromEntries(keys.map((k, step) => [k, Object.fromEntries(IDS.map((id) => [id, {
      done: months.map((_, m) => 4 + ((m * 5 + id * 3 + step) % 9)),
      plan: months.map((_, m) => (m > 3 ? 6 + ((m + id) % 7) : null)),
    }]))])),
  }
}

const VIEWS = ['Progress', 'Late work', 'Monthly']
const SCREENS = [[1536, 730], [1280, 585], [1920, 1080]]

async function open(page, user = F.PM) {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, user)
  await page.route('**/api/v1/contractor-progress', (route) => route.fulfill({ json: sample() }))
  await page.goto('/reports/contractors')
  return errors
}
const settled = (page) => expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
const view = (page, name) => page.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true }).click()
const boxes = (page) => page.locator('.cp-card').evaluateAll((cards) => cards.map((c) => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }))
const scrolls = (page) => page.evaluate(() => [document.scrollingElement, document.querySelector('.ik-stage')].some((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1))

for (const [width, height] of SCREENS) {
  test(`the three views share four boxes and nothing scrolls at ${width}x${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    const errors = await open(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Contractors' })).toBeVisible()
    await settled(page)
    let first
    for (const name of VIEWS) {
      await view(page, name)
      await expect(page.locator('.cp-card')).toHaveCount(4)
      first ??= await boxes(page)
      await expect.poll(() => boxes(page), name).toEqual(first)
      expect(await scrolls(page), name).toBe(false)
      await page.screenshot({ path: info.outputPath(`${name}-${width}.png`) })
    }
    expect(errors).toEqual([])
  })
}

test('no view has an accessibility violation; late work opens its list by keyboard', async ({ page }) => {
  await open(page)
  await settled(page)
  for (const name of VIEWS) {
    await view(page, name)
    await expect(page.locator('.cp-card')).toHaveCount(4)
    const found = await new AxeBuilder({ page }).include('.ik-page').analyze()
    expect(found.violations.map((v) => `${name}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([])
  }
  await view(page, 'Late work')
  await page.getByRole('button', { name: /late of/ }).first().press('Enter')
  const panel = page.getByRole('dialog')
  await expect(panel.getByRole('link', { name: 'KR1000' })).toBeVisible()
  await panel.evaluate((el) => Promise.all(el.closest('.ik-drawer-root').getAnimations({ subtree: true }).map((a) => a.finished)))
  expect((await new AxeBuilder({ page }).include('[role=dialog]').analyze()).violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
})

test('one contractor is picked out and stays in the address', async ({ page }) => {
  await open(page)
  await settled(page)
  await page.getByRole('button', { name: /^Contractor:/ }).click()
  await page.getByRole('option', { name: NAMES[1] }).click()
  await expect(page).toHaveURL(/contractor=2/)
  await expect(page.locator('.cp-row.is-dim').first()).toBeVisible()
  await view(page, 'Monthly')
  await expect(page.locator('.cp-who').first()).toHaveText(NAMES[1])
})

test('a contractor is not offered the page', async ({ page }) => {
  await open(page, F.CONTRACTOR)
  await expect(page.getByRole('heading', { level: 1, name: 'Contractors' })).toHaveCount(0)
})
