// UEP-40 screenshots at 1366×768 from the mocked API, for the PR. Each page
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

  test('tests page, the reason menu opening upwards', async ({ page }) => {
    await signIn(page)
    await page.goto('/drive-test?tab=tests')
    await expect(page.getByRole('heading', { level: 1, name: 'Drive test · Tests' })).toBeVisible()
    await page.getByRole('checkbox', { name: 'Select every site shown' }).check()
    await page.getByRole('radio', { name: 'Send back → Round 2' }).click()
    await page.getByRole('combobox', { name: 'Reason' }).click()
    await expect(page.locator('.uep-select.is-up')).toBeVisible()
    await settle(page)
    await shot(page, 'tests-reason-up')
  })

  test('tests page, sites with contractors', async ({ page }) => {
    await signIn(page)
    await page.goto('/drive-test?tab=tests&view=with')
    await expect(page.getByText('Showing sites with contractors')).toBeVisible()
    await settle(page)
    await shot(page, 'tests-with-contractors')
  })

  test('history, reviewed drive tests', async ({ page }) => {
    await signIn(page)
    await page.goto('/drive-test?tab=history&view=reviewed')
    await expect(page.getByRole('table', { name: 'Reviewed drive tests' })).toBeVisible()
    await settle(page)
    await shot(page, 'history-reviewed')
  })

  test('a sent-back drive test asks what changed', async ({ page }) => {
    const villages = [{ id: 1, code: 'V1001', name: 'گلزار' }, { id: 2, code: 'V1002', name: 'رابر' }]
    const row = {
      work_item_id: 1, site_code: 'KR-0001', province: 'کرمان', site_type: 'New site',
      requested_technologies: ['2G', '3G'], on_air_date: '2026-09-01', sla_days: 14, days_since_assigned: 9,
      status: 'sent_back', sent_back_comment: 'The route did not cover the village centre.', villages,
    }
    await signIn(page, F.CONTRACTOR)
    await page.route('**/api/v1/drive-tests/my/**', (route) => {
      const body = new URL(route.request().url()).pathname.endsWith('/counts') ? { todo: 1, submitted: 0 } : [row]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    })
    await page.goto('/my-drive-tests')
    await expect(page.getByRole('textbox', { name: /What did you change/ })).toBeVisible()
    await settle(page)
    await shot(page, 'sent-back-panel')
  })

  test('contractor home with the Returned row', async ({ page }) => {
    const [, who, summary] = HOME_ROLES.find(([name]) => name === 'contractor')
    const returned = F.homeTicket('case_returned', 'Returned', 'Correct returned villages', '/filing?tab=returned',
      { on_time: 3, age: 2, unit: 'villages' })
    const groups = summary.groups.map((g) => (g.key === 'acceptance' ? { ...g, tickets: [returned, ...g.tickets] } : g))
    const totals = { ...summary.totals, todo: summary.totals.todo + 3, todo_on_time: summary.totals.todo_on_time + 3 }
    await signIn(page, who)
    await serveHome(page, { ...summary, groups, totals })
    await page.goto('/home')
    await expect(page.getByRole('button', { name: 'Returned, 3 villages, show list' })).toBeVisible()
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

  for (const [list, label] of [['categories', null], ['dt', 'DT send-back'], ['return', 'Validation return']]) {
    test(`admin reasons, ${list}`, async ({ page }) => {
      await signIn(page, ADMIN)
      await page.goto('/admin?tab=reasons')
      await expect(page.getByRole('table', { name: 'Rejection categories' })).toBeVisible()
      if (label) await page.getByRole('button', { name: label }).click()
      if (list === 'categories') await page.getByRole('button', { name: 'Edit' }).nth(2).click()
      await settle(page)
      await shot(page, `admin-reasons-${list}`)
    })
  }
})
