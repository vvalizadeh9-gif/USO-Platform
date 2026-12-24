// Insights > Budget (UEP-92): the four tabs fit one screen, work by keyboard and
// on a phone, carry no accessibility violation, and a file goes in and out.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { budgetPreview, budgetSample, budgetSources } from '../src/test/budgetSample.js'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const TABS = ['Budget', 'Moves year by year', 'Provinces', 'Sources']
const SCREENS = [[1536, 730], [1280, 585], [1920, 1080]]

async function open(page, { user, budget = budgetSample(), sources = budgetSources() } = {}) {
  const sent = [], errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, user)
  const reply = (path, json) => page.route(path, (route) => { sent.push(new URL(route.request().url())); return route.fulfill({ json: typeof json === 'function' ? json(route) : json }) })
  await reply(/\/api\/v1\/budget(\?.*)?$/, budget)
  await reply('**/api/v1/budget/sources', sources)
  await reply('**/api/v1/budget/sources/preview', budgetPreview())
  await reply('**/api/v1/budget/sources/commit', { id: 9, source: 'allocated', summary: '11 years, 130.0 T' })
  await page.route('**/api/v1/budget/files/*/take-out', (route) => { sent.push(new URL(route.request().url())); return route.fulfill({ status: 204 }) })
  await page.goto('/reports/budget')
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible()
  await settled(page)
  return { sent, errors }
}
async function settled(page) {
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-(entering|regrowing)/)
}
const tab = (page, name) => page.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true }).click()

/** Nothing scrolls, and no words reach past their card. */
const spills = (page) => page.evaluate(() => {
  const long = [document.scrollingElement, document.querySelector('.ik-stage'), ...document.querySelectorAll('.bu-account, .bu-list, .bu-plot')]
    .filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1).map((el) => el.className || el.tagName)
  const past = [...document.querySelectorAll('.bu-page :is(.ik-card, .adm-card)')].flatMap((card) => {
    const box = card.getBoundingClientRect()
    return [...card.querySelectorAll('h2, p, b, button, text, label')].filter((el) => el.getClientRects().length).filter((el) => {
      const r = el.getBoundingClientRect()
      return r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1
    }).map((el) => el.textContent.trim())
  })
  return [...long, ...past]
})

for (const [width, height] of SCREENS) {
  test(`every tab fits ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const { errors } = await open(page)
    for (const name of TABS) {
      await tab(page, name)
      await settled(page)
      expect(await spills(page), name).toEqual([])
    }
    expect(errors).toEqual([])
  })
}

test('no accessibility violation on any tab', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  for (const name of TABS) {
    await tab(page, name)
    await settled(page)
    const { violations } = await new AxeBuilder({ page }).include('.ik-stage').analyze()
    expect(violations.map((v) => `${name} ${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
  }
})

test('the ticks, the design and the year work by keyboard and stay together', async ({ page }) => {
  await open(page)
  const card = page.locator('.ik-card.is-years')
  await expect(card.getByText('Not used', { exact: true })).toBeVisible()
  await card.getByRole('checkbox', { name: /Depreciated/ }).focus()
  await page.keyboard.press('Space')
  await expect(card.getByText('Not depreciated', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(card.getByText('Not depreciated', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: /^1403, allocated budget/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.ik-card.is-held').getByRole('heading', { name: '1403' })).toBeVisible()
  await tab(page, 'Moves year by year')
  await expect(page.locator('.ik-card.is-held').getByRole('heading', { name: '1403' })).toBeVisible()
})

test('the price filters ask the server again', async ({ page }) => {
  const { sent } = await open(page)
  await page.getByRole('button', { name: /Price date/ }).click()
  await page.getByRole('option', { name: 'Price by assignment date' }).click()
  await expect.poll(() => sent.at(-1).search).toBe('?price_date=assigned&moved=new')
})

test('a province opens its account, and Play walks through the years', async ({ page }) => {
  await open(page)
  await tab(page, 'Provinces')
  await page.getByRole('list', { name: 'Provinces in order' }).getByRole('button', { name: /Kerman/ }).click()
  await expect(page.getByRole('heading', { name: 'Kerman' })).toBeVisible()
  await page.getByText('Gaps', { exact: true }).click()
  await expect(page.getByRole('radio', { name: /Not accepted/ })).toBeChecked()
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByRole('button', { name: '1396' })).toHaveAttribute('aria-pressed', 'true')
})

test('a file is shown first, then goes in; the one in use can be taken out', async ({ page }) => {
  const { sent } = await open(page)
  await tab(page, 'Sources')
  await page.getByLabel('File', { exact: true }).setInputFiles({ name: 'new.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') })
  await expect(page.getByText('11 years, 130.0 T')).toBeVisible()
  await page.getByRole('button', { name: 'Bring it in' }).click()
  await expect(page.getByText('Allocated budget: 11 years, 130.0 T')).toBeVisible()
  expect(sent.some((u) => u.pathname.endsWith('/sources/commit'))).toBe(true)
  await page.getByRole('button', { name: 'Allocated budget files' }).click()
  await page.getByRole('button', { name: 'Take out' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'UEP goes back to budget-1404.xlsx' })).toBeVisible()
  await page.getByRole('button', { name: 'Take it out' }).click()
  await expect.poll(() => sent.some((u) => u.pathname.endsWith('/budget/files/3/take-out'))).toBe(true)
})

test('without the files it says which are missing', async ({ page }) => {
  await open(page, { budget: { ready: false, missing: ['Allocated budget', 'Price book'] } })
  await expect(page.getByText('Allocated budget and Price book are not in UEP yet')).toBeVisible()
  await page.getByRole('button', { name: 'Go to Sources' }).click()
  await expect(page.getByRole('heading', { name: 'Files in use' })).toBeVisible()
})

test('someone without access does not get in', async ({ page }) => {
  await signIn(page, F.CONTRACTOR)
  await page.goto('/reports/budget')
  await expect(page.locator('.bu-page')).toHaveCount(0)
})

test('on a phone the page is one column that never moves sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  for (const name of TABS) {
    await tab(page, name)
    await settled(page)
    expect(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
  }
})
