// UEP-40 screenshots at 1366×768 from the mocked API, for the PR (its Drive test
// pages were replaced in UEP-83). Each page
// is checked not to scroll before it is taken. Skipped in a normal run; to
// take them:
//   UEP40_CAPTURE_DIR=<out-dir> npx playwright test e2e/captureUep40.spec.js
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { HOME_ROLES, serveHome } from './homeRoles.js'
import { signIn } from './mockApi.js'

const out = process.env.UEP40_CAPTURE_DIR
const ADMIN = { id: 2, username: 'admin', full_name: 'Mina Rahimi', role: { name: 'Admin' }, must_change_password: false }

async function settle(page) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
  const scrolls = await page.evaluate(() => document.scrollingElement.scrollHeight > window.innerHeight)
  expect(scrolls).toBe(false)
}

const shot = (page, name) => page.screenshot({ path: `${out}/uep40-${name}.png` })

test.describe('UEP-40 screenshots', () => {
  test.skip(!out, 'set UEP40_CAPTURE_DIR to take them')
  test.use({ viewport: { width: 1366, height: 768 } })

  test('contractor home with the Returned row', async ({ page }) => {
    const [, who, summary] = HOME_ROLES.find(([name]) => name === 'contractor')
    const returned = F.homeTicket('case_returned', 'Returned', 'Correct returned villages', '/filing?tab=returned',
      { on_time: 3, age: 2, unit: 'villages' })
    const groups = summary.groups.map((g) => (g.key === 'acceptance' ? { ...g, tickets: [returned, ...g.tickets] } : g))
    const totals = { ...summary.totals, todo: summary.totals.todo + 3, todo_on_time: summary.totals.todo_on_time + 3 }
    await signIn(page, who)
    await serveHome(page, { ...summary, groups, totals })
    await page.goto('/home')
    await expect(page.locator('[data-queue="case_returned"]')).toBeVisible()
    await settle(page)
    await shot(page, 'home-contractor-returned')
  })

  for (const [name, who] of [['pm', F.PM], ['contractor', F.CONTRACTOR]]) {
    test(`pipeline with pending rows, ${name}`, async ({ page }) => {
      await signIn(page, who)
      await page.goto('/reports/status?tab=national')
      await expect(page.getByRole('heading', { name: 'Compare' }).first()).toBeVisible({ timeout: 20000 })
      await settle(page)
      await shot(page, `pipeline-${name}`)
    })
  }

  for (const [list, label] of [['ict', null], ['cra', 'CRA rejection'], ['dt', 'DT send-back'], ['return', 'Validation return']]) {
    test(`admin reasons, ${list}`, async ({ page }) => {
      await signIn(page, ADMIN)
      await page.goto('/admin?tab=reasons')
      await expect(page.getByRole('table', { name: 'ICT rejection' })).toBeVisible()
      if (label) await page.getByRole('button', { name: label }).click()
      if (!label) await page.getByRole('button', { name: 'Edit' }).nth(2).click()
      await settle(page)
      await shot(page, `admin-reasons-${list}`)
    })
  }
})
