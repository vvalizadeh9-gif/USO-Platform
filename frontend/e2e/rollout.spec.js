// Rollout today (UEP-55), against a fixture API: a Viewer lands on it, it fits
// 1366x768 and 1440x900 with no page scroll, light whatever theme is stored, axe finds nothing
// serious, and a funnel step opens its Insights page. Screenshots when asked:
//   UEP55_CAPTURE_DIR=<out-dir> npx playwright test e2e/rollout.spec.js --trace off
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'

const VIEWER = { ...PM, id: 3, username: 'gm', role: { name: 'Viewer' } }
const out = process.env.UEP55_CAPTURE_DIR

const step = (key, label, villages, sites, base, pct, this_month = null) =>
  ({ key, label, villages, sites, base, pct, this_month })
const rank = (list, from = 1) => list.map(([name, value], i) => ({ rank: from + i, key: name, name, value }))
const ROLLOUT = {
  generated_at: '2026-12-14T05:10:00+00:00',
  month: { label: 'Azar 1405', day: 23, days: 30 },
  strip: [
    { key: 'on_air', label: 'On air', now: 109, ref: 98, delta: 11, series: [88, 94, 101, 97, 110, 109] },
    { key: 'dt_done', label: 'Drive-tested', now: 93, ref: 80, delta: 16, series: [60, 66, 74, 80, 88, 93] },
    { key: 'ict_approved', label: 'ICT approved', now: 60, ref: 71, delta: -15, series: [null, null, 72, 70, 66, 60] },
    { key: 'cra_approved', label: 'CRA approved', now: 43, ref: 47, delta: -9, series: [null, null, 51, 48, 46, 43] },
  ],
  funnel: {
    bottleneck: 'both_approved',
    steps: [
      step('assigned', 'Assigned', 3240, 1180, null, null),
      step('on_air', 'On air', 2226, 820, 'assigned', 68.7, 109),
      step('dt_done', 'Drive-tested', 1572, 590, 'on_air', 70.6, 93),
      step('ict_approved', 'ICT approved', 870, 301, 'dt_done', 55.3, 60),
      step('cra_approved', 'CRA approved', 1130, 402, 'dt_done', 71.9, 43),
      step('both_approved', 'Accepted', 428, 150, 'dt_done', 27.2, 30),
    ],
  },
  provinces: {
    number: {
      max: 120,
      top: rank([['Tehran', 120], ['Razavi Khorasan', 96], ['Isfahan', 88]]),
      bottom: rank([['Ilam', 6], ['South Khorasan', 4], ['Semnan', 2]], 29),
    },
    rate: {
      max: 71,
      top: rank([['Qom', 71], ['Yazd', 64], ['Markazi', 61]]),
      bottom: rank([['Sistan & Baluchestan', 9], ['Kohgiluyeh & Boyer-Ahmad', 7], ['Ilam', 4]], 29),
    },
  },
  subscribed: false,
}

async function open(page, theme = 'light', size = { width: 1366, height: 768 }) {
  await page.setViewportSize(size)
  await page.addInitScript((t) => localStorage.setItem('uep-theme', t), theme)
  await signIn(page, VIEWER)
  await page.route('**/api/v1/kpi/rollout', (route) => route.fulfill({ json: ROLLOUT }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Rollout today', level: 1 })).toBeVisible()
  await page.waitForTimeout(1500)
}

test('a Viewer lands on Rollout today', async ({ page }) => {
  await open(page)
  await expect(page).toHaveURL(/\/rollout$/)
  await expect(page.getByText('Azar 1405, day 23 of 30')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Accepted: 428 villages/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rollout today' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Status', exact: true })).toBeVisible()
})

for (const theme of ['light', 'dark']) {
  for (const size of [{ width: 1366, height: 768 }, { width: 1440, height: 900 }]) {
    test(`fits one screen, with ${theme} stored, ${size.width}`, async ({ page }) => {
      await open(page, theme, size)
      const overflow = await page.evaluate(() => [...document.querySelectorAll('*')]
        .filter((e) => e.scrollHeight > e.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY)).length)
      expect(overflow).toBe(0)
      expect(await page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight)).toBe(true)
      const serious = (await new AxeBuilder({ page }).analyze()).violations.filter((v) => ['serious', 'critical'].includes(v.impact))
      expect(serious.map((v) => v.id)).toEqual([])
      await expect(page.locator('body')).toHaveClass(/light/)
      if (out) await page.screenshot({ path: `${out}/rollout-today-${theme}-${size.width}.png` })
    })
  }
}

test('a funnel step opens its Insights page and a province opens the Map with it picked', async ({ page }) => {
  await open(page)
  await page.locator('a[aria-label^="ICT approved: 870"] .rt-bar').click()
  await expect(page).toHaveURL(/\/reports\/acceptance$/)
  await page.goBack()
  await page.getByRole('link', { name: /Ilam/ }).first().click()
  await expect(page).toHaveURL(/\/reports\/map\?province=Ilam$/)
})

test('the Monday email can be turned on', async ({ page }) => {
  await open(page)
  await page.route('**/api/v1/kpi/rollout/subscription', (route) => route.fulfill({ json: { subscribed: true } }))
  await page.getByRole('button', { name: 'Send me this every Monday' }).click()
  await expect(page.getByRole('button', { name: 'Every Monday, 08:00' })).toHaveAttribute('aria-pressed', 'true')
})
