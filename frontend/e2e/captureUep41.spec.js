// UEP-41 screenshots at 1366×768 from the mocked API, for the PR. Each page
// is checked not to scroll before it is taken. Skipped in a normal run; to
// take them:
//   UEP41_CAPTURE_DIR=<out-dir> npx playwright test e2e/captureUep41.spec.js
import { expect, test } from '@playwright/test'
import { casesHistory, casesVillages } from './casesFixtures.js'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const out = process.env.UEP41_CAPTURE_DIR
const COORDINATOR = { id: 3, username: 'coord', full_name: 'Sara Karimi', role: { name: 'Coordinator' }, must_change_password: false }

async function settle(page) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
  const scrolls = await page.evaluate(() => document.scrollingElement.scrollHeight > window.innerHeight)
  expect(scrolls).toBe(false)
}

const shot = (page, name) => page.screenshot({ path: `${out}/uep41-${name}.png` })
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

// ------------------------------------------------------------ History tab
const NAMES = ['صیادلر', 'موتور چنگيز', 'موردوییه', 'چاه سرخ', 'گنبدکنار', 'شهرک سرجنگل', 'دیزج', 'کیاسر']
const STATUSES = ['waiting', 'waiting', 'returned', 'confirmed', 'confirmed', 'waiting', 'confirmed', 'returned']
const day = (d) => `2026-12-${String(d).padStart(2, '0')}`

function filing(i) {
  const status = STATUSES[i % STATUSES.length]
  return {
    submission_id: 500 + i, village_id: i + 1, village_code: String(100001 + i), village_name: NAMES[i % NAMES.length],
    site_code: `SB0${401 + i}`, province: i % 2 ? 'اصفهان' : 'گیلان', authority: 'ICT', round: status === 'returned' ? 1 : 1 + (i % 2),
    techs: [{ tech: '2G', result: 'approved' }, { tech: '3G', result: 'approved' }, { tech: '4G', result: i % 3 ? 'approved' : 'rejected' }],
    letter_no: String(9870 + i), letter_date: day(Math.max(1, 4 - (i % 4))), letter_date_shamsi: '1405/09/12',
    filed_by: i % 4 === 3 ? 'Vahid Valizadeh' : 'Majid Naseri', filed_at: `${day(Math.max(1, 5 - Math.floor(i / 3)))}T${String(9 + (i % 8)).padStart(2, '0')}:10:00`,
    by_staff: i % 4 === 3, status, reviewed_by: status === 'waiting' ? null : 'Vahid Valizadeh',
    reviewed_at: status === 'waiting' ? null : `${day(5)}T10:00:00`,
    review_comment: status === 'returned' ? 'Wrong attachment' : null,
  }
}
const FILINGS = Array.from({ length: 14 }, (_, i) => filing(i))

function filingDetail(id) {
  const row = FILINGS.find((r) => r.submission_id === id) || FILINGS[0]
  return {
    ...row,
    comment: 'Letter received from the ICT office; 4G is rejected for coverage.',
    evidence: [
      { id: 1, filename: 'ict-letter-9870.pdf', kind: 'pdf', role: 'scan', content_type: 'application/pdf', size_bytes: 182000, pages: 2 },
      { id: 2, filename: 'results.xlsx', kind: 'xlsx', role: 'attachment', content_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size_bytes: 9400, pages: null },
    ],
    chain: [
      { title: 'Filed by Majid Naseri', at: `${day(1)}T09:10:00`, date: day(1), sub: '2G approved, 3G approved, 4G rejected · letter 9861', dot: 'filed' },
      { title: 'Returned by Vahid Valizadeh', at: `${day(2)}T11:00:00`, date: day(2), sub: 'Wrong attachment', dot: 'returned' },
      { title: 'Filed again by Majid Naseri', at: row.filed_at, date: row.filed_at.slice(0, 10), sub: `2G approved, 3G approved, 4G rejected · letter ${row.letter_no}`, dot: 'filed' },
      ...(row.status === 'confirmed' ? [{ title: 'Confirmed by Vahid Valizadeh', at: `${day(5)}T10:00:00`, date: day(5), sub: 'counted as ICT rejected', dot: 'rejected' }] : []),
    ],
  }
}

async function serveFilings(page) {
  await page.route('**/api/v1/acceptance/filings**', (route) => {
    const path = new URL(route.request().url()).pathname
    const id = path.match(/\/filings\/(\d+)$/)
    if (id) return json(route, filingDetail(Number(id[1])))
    return json(route, { rows: FILINGS, total: FILINGS.length, next_cursor: null })
  })
}

// ------------------------------------------------------- the filling panel
const RETURNED = {
  by: 'Vahid Valizadeh', role: 'PM', at: '2026-12-04T10:05:00', reason: 'Wrong attachment', round: 1,
  techs: { '2G': 'approved', '3G': 'approved', '4G': 'rejected' }, category: 'contractor',
  letter_no: '9871', letter_date: '2026-12-01', comment: '4G rejected for coverage.',
}

function villageHistory() {
  const base = casesHistory()
  const step = (kind, title, date, delta, extra = {}) => ({ kind, title, date, status_step: true, delta_days: delta, sub: null, note: null, actor: null, letter: null, ...extra })
  return {
    ...base,
    steps: [
      step('dt', 'DT approved', '2026-09-18', null, { sub: 'by Farid Amini' }),
      step('submitted', 'Submitted to ICT', '2026-09-24', 6, { sub: 'Batch #36', letter: { no: '4412', date_shamsi: '1405/07/02' } }),
      step('rejected', 'Rejected · Contractor', '2026-11-12', 49, { sub: 'to Contractor A basket' }),
      step('filed', 'Filed · 2G approved, 3G approved, 4G rejected', '2026-11-28', 16, { sub: 'Majid Naseri · letter 9871' }),
      step('returned', 'Returned by Vahid Valizadeh (PM)', '2026-12-04', 6, { sub: 'Wrong attachment' }),
      step('filed', 'Re-filed · 2G approved, 3G approved', '2026-12-04', 0, { sub: 'Majid Naseri · letter 9874' }),
      step('returned', 'Returned by Sara Karimi (Coordinator)', '2026-12-05', 1, { sub: 'Scan is unreadable' }),
      step('comment', 'Comment · Contractor A', '2026-12-05', 0, { status_step: false, note: 'Rescanning today.' }),
      { kind: 'now', title: 'Now · in Contractor A basket', date: '2026-12-05', status_step: true, delta_days: 1, over_sla: false, state: 'rejected' },
    ],
  }
}

async function serveFilling(page) {
  await page.route('**/api/v1/acceptance/inbox**', (route) => {
    const body = casesVillages('ICT')
    body.can = { record_letters: true, comment: true, change_basket: false, lands_directly: false, read_only: false }
    body.rows = body.rows.map((r, i) => (i === 0 ? { ...r, returned: RETURNED, status_bucket: 'waiting', state: 'waiting' } : r))
    return json(route, body)
  })
  await page.route(/\/api\/v1\/acceptance\/cases\/\d+\/history/, (route) => json(route, villageHistory()))
}

// ----------------------------------------------------- notification center
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()
const daysAgo = (d) => {
  const t = new Date()
  t.setDate(t.getDate() - d)
  t.setHours(15, 20, 0, 0)
  return t.toISOString()
}
const village = (key, kind, title, place, sub, at, unread) => ({
  key, kind, title, place, sub, at, unread, target: { page: 'filing', authority: title.startsWith('CRA') ? 'CRA' : 'ICT', village_id: 12 },
})
const site = (key, kind, title, sub, at, unread) => ({
  key, kind, title, place: null, sub, at, unread, target: { page: 'drive_test', site_code: title.split(' · ')[1], work_item_id: 31 },
})
const FEEDS = {
  contractor: [
    village('a', 'returned', 'CRA returned ·', 'صیادلر', 'Wrong attachment · by Vahid Valizadeh', ago(25), true),
    village('b', 'approved', 'ICT approved ·', 'صیادلر', 'Confirmed by Vahid Valizadeh', ago(50), true),
    site('c', 'dt_sent_back', 'Drive test sent back · CE0131', 'Route incomplete · round 2', ago(110), true),
    village('d', 'comment', 'ICT comment ·', 'کیاسر', 'Power confirmed the date · by Sara Karimi', ago(200), false),
    site('e', 'dt_confirmed', 'DT confirmed · CE0265', 'Acceptance has started for 3 villages', daysAgo(1), false),
    village('f', 'rejected', 'CRA rejected · Contractor ·', 'دیزج', 'Now in your basket', daysAgo(2), true),
    village('g', 'approved', 'ICT approved ·', 'موردوییه', 'Confirmed by Sara Karimi', daysAgo(9), false),
  ],
  staff: [
    village('p1', 'filing_to_check', 'ICT filing to check ·', 'کیاسر', '2G approved, 4G approved · by Majid Naseri', ago(18), true),
    site('p2', 'dt_submitted', 'Drive test sent again · CE0131', 'Round 2 · “Route redone on the east side”', ago(32), true),
    village('p3', 'filing_to_check', 'CRA filing to check ·', 'صیادلر', '2G rejected · Contractor · by Majid Naseri', ago(70), true),
    site('p4', 'dt_submitted', 'Drive test submitted · CE0412', 'Infinitel · DT date 30 Nov', daysAgo(1), false),
    village('p5', 'filing_to_check', 'ICT filing to check ·', 'دیزج', '2G approved, 3G approved · by Ali Rezaei', daysAgo(2), false),
    site('p6', 'dt_submitted', 'Drive test submitted · CE0388', 'Pars Tel · DT date 21 Nov', daysAgo(10), false),
  ],
}
async function serveFeed(page, items) {
  await page.route('**/api/v1/me/notifications/**', (route) => {
    if (route.request().method() !== 'GET') return route.fulfill({ status: 204 })
    return json(route, { items, unread_count: items.filter((i) => i.unread).length, enabled: true })
  })
}

// --------------------------------------------------------------- PIP card
function progressWith(change, { internalVisible = true } = {}) {
  const prog = structuredClone(F.accProgress)
  prog.internal_visible = internalVisible
  const current = prog.months.find((m) => m.is_current)
  current.village = { ...current.village, ...change }
  if (!internalVisible) {
    for (const m of prog.months) {
      for (const k of ['village', 'ict', 'cra']) m[k] = { ...m[k], internal_plan: null, internal_plan_cumulative: null }
    }
  }
  return prog
}
const PIPS = {
  pm: progressWith({
    approved: 61, internal_plan: 320, contractor_plan: 240, internal_actual: 61, contractor_actual: 61,
    internal_gap: -259, contractor_gap: -179, internal_expected_today: 74, contractor_expected_today: 56,
    contractors_with_plan: 3, contractors_total: 5,
  }),
  coordinator: progressWith({
    approved: 18, internal_plan: 320, contractor_plan: 180, internal_actual: 61, contractor_actual: 47,
    internal_gap: -259, contractor_gap: -133, internal_expected_today: 74, contractor_expected_today: 42,
    contractors_with_plan: 2, contractors_total: 3,
  }),
  'contractor-plan': progressWith({
    approved: 6, contractor_plan: 24, contractor_actual: 6, contractor_gap: -18, contractor_expected_today: 5,
    contractor_plan_approved_on: '2026-11-28', plans_waiting: 0, plan_submitted: false,
  }, { internalVisible: false }),
  'contractor-no-plan': progressWith({
    approved: 1, contractor_plan: null, contractor_plan_cumulative: null, contractor_actual: 1,
    plans_waiting: 4, plan_submitted: false,
  }, { internalVisible: false }),
}

test.describe('UEP-41 screenshots', () => {
  test.skip(!out, 'set UEP41_CAPTURE_DIR to take them')
  test.use({ viewport: { width: 1366, height: 768 } })

  for (const [name, who] of [['contractor', F.CONTRACTOR], ['pm', F.PM]]) {
    test(`history tab, ${name}`, async ({ page }) => {
      await signIn(page, who)
      await serveFilings(page)
      await page.goto('/filing/ict?view=history')
      await expect(page.getByText('This filing')).toBeVisible()
      await settle(page)
      await shot(page, `history-${name}`)
    })
  }

  for (const open of [false, true]) {
    test(`filling panel, history ${open ? 'open' : 'closed'}`, async ({ page }) => {
      await signIn(page, F.CONTRACTOR)
      await serveFilling(page)
      await page.goto('/filing/ict')
      const button = page.getByRole('button', { name: /^History \(\d+\)$/ })
      await expect(button).toBeVisible()
      if (open) {
        await button.click()
        await expect(page.getByRole('dialog', { name: 'ICT history' })).toBeVisible()
      }
      await settle(page)
      // The panel itself never scrolls at this size.
      const panelScrolls = await page.locator('.fr-panel-body').first().evaluate((el) => el.scrollHeight > el.clientHeight)
      expect(panelScrolls).toBe(false)
      await shot(page, `filling-history-${open ? 'open' : 'closed'}`)
    })
  }

  for (const [name, who, feed] of [['contractor', F.CONTRACTOR, 'contractor'], ['pm', F.PM, 'staff']]) {
    for (const tab of ['all', 'unread']) {
      test(`notifications, ${name}, ${tab}`, async ({ page }) => {
        await signIn(page, who)
        await serveFeed(page, FEEDS[feed])
        await page.goto('/home')
        await page.getByRole('button', { name: /^Notifications, \d+ unread$/ }).click()
        const panel = page.getByRole('dialog', { name: 'Notifications' })
        await expect(panel).toBeVisible()
        if (tab === 'unread') await panel.getByRole('tab', { name: /Unread/ }).click()
        await settle(page)
        await shot(page, `notifications-${name}-${tab}`)
      })
    }
  }

  for (const [name, who] of [['pm', F.PM], ['coordinator', COORDINATOR], ['contractor-plan', F.CONTRACTOR], ['contractor-no-plan', F.CONTRACTOR]]) {
    test(`PIP card, ${name}`, async ({ page }) => {
      await signIn(page, who)
      await page.route('**/api/v1/acceptance/progress**', (route) => json(route, PIPS[name]))
      await page.goto('/reports/acceptance')
      await expect(page.getByTestId('pip-approved')).toBeVisible()
      await settle(page)
      await shot(page, `pip-${name}`)
    })
  }
})
