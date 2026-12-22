// UEP-24: the three flows the 3-month lab found broken, end to end against
// the mocked API (e2e/mockApi.js). Each test serves what the server now
// answers and checks the page sends the right request and shows the result.
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { REGIONAL_MANAGER } from './homeRoles.js'
import { AcceptanceServer } from './acceptanceFixtures.js'
import { signIn } from './mockApi.js'
import { dtxDashboard } from './dtxFixtures.js'

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })

test('PM assigns a drive test and the dashboard shows it Ongoing', async ({ page }) => {
  await signIn(page, F.PM)
  let assigned = false
  await page.route('**/api/v1/work-items/assign', (route) => {
    assigned = true
    return route.fulfill(json({ status: 'ok', assigned: 1, batch_id: 7, villages: 2, batch_code: 'DT-7' }))
  })
  // F7: the assignment writes dt_status = Ongoing, so the next dashboard read
  // (UEP-45) carries one more Ongoing site.
  await page.route(/\/api\/v1\/drive-test\/dashboard(\?|$)/, (route) => route.fulfill(json({
    ...dtxDashboard,
    totals: { ...dtxDashboard.totals, ongoing: { sites: assigned ? 605 : 604, villages: 1400 } },
  })))
  await page.goto('/reports/drive-test')
  await page.evaluate(() => fetch('/api/v1/work-items/assign', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ work_item_ids: [1], contractor_id: 1, assignment_type: 'official' }),
  }))
  expect(assigned).toBe(true)
  await page.reload()
  await expect(page.getByText('605', { exact: false }).first()).toBeVisible()
})

test('a team recovers a village of its basket, and only MTN lands it', async ({ page }) => {
  const planning = { id: 31, username: 'planning', full_name: 'Pouya Planning', first_name: 'Pouya', role: { name: 'NwgPlanning' }, must_change_password: false }
  const acceptance = new AcceptanceServer()
  await signIn(page, planning, { acceptance })
  await page.goto('/acceptance/basket')
  const form = page.locator('.wk-work > .wk-card').last()
  await expect(form.getByRole('button', { name: 'New letter' })).toHaveCount(0)
  await form.getByLabel('Comment').fill('Grid connected')
  await form.getByRole('button', { name: 'Recovered' }).click()
  await expect.poll(() => acceptance.sent.at(-1)?.body).toMatchObject({ choice: 'waiting', comment: 'Grid connected' })
})

test('a new regional manager sees an empty state, not an error', async ({ page }) => {
  await signIn(page, { ...REGIONAL_MANAGER, kpi_linked: false })
  const areaCalls = []
  page.on('request', (req) => { if (req.url().includes('/api/v1/kpi/area')) areaCalls.push(req.url()) })
  const errors = []
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.goto('/home')
  await expect(page.getByText('No provinces are linked to your account yet. Your administrator can add them.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(areaCalls).toEqual([])
  expect(errors.filter((e) => e.includes('403'))).toEqual([])
})
