// Rollout today (UEP-55), against a fixture API: a Viewer lands on it, it fits
// 1366x768 and 1440x900 with no page scroll, light whatever theme is stored, axe finds nothing
// serious, and a funnel step opens its Insights page. Screenshots when asked:
//   UEP55_CAPTURE_DIR=<out-dir> npx playwright test e2e/rollout.spec.js --trace off
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'
import { ROLLOUT } from './rolloutFixtures.js'

const VIEWER = { ...PM, id: 3, username: 'gm', role: { name: 'Viewer' } }
const out = process.env.UEP55_CAPTURE_DIR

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
