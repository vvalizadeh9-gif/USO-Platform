// UEP-41 screenshots at 1366×768 from the mocked API, for the PR. Each page
// is checked not to scroll before it is taken. Skipped in a normal run; to
// take them:
//   UEP41_CAPTURE_DIR=<out-dir> npx playwright test e2e/captureUep41.spec.js
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const out = process.env.UEP41_CAPTURE_DIR

async function settle(page) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
  const scrolls = await page.evaluate(() => document.scrollingElement.scrollHeight > window.innerHeight)
  expect(scrolls).toBe(false)
}

const shot = (page, name) => page.screenshot({ path: `${out}/uep41-${name}.png` })
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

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
    village('p1', 'filing_to_check', 'ICT letter to check ·', 'کیاسر', '2G approved, 4G approved · by Majid Naseri', ago(18), true),
    site('p2', 'dt_submitted', 'Drive test sent again · CE0131', 'Round 2 · “Route redone on the east side”', ago(32), true),
    village('p3', 'filing_to_check', 'CRA letter to check ·', 'صیادلر', '2G rejected · Contractor · by Majid Naseri', ago(70), true),
    site('p4', 'dt_submitted', 'Drive test submitted · CE0412', 'Infinitel · DT date 30 Nov', daysAgo(1), false),
    village('p5', 'filing_to_check', 'ICT letter to check ·', 'دیزج', '2G approved, 3G approved · by Ali Rezaei', daysAgo(2), false),
    site('p6', 'dt_submitted', 'Drive test submitted · CE0388', 'Pars Tel · DT date 21 Nov', daysAgo(10), false),
  ],
}
async function serveFeed(page, items) {
  await page.route('**/api/v1/me/notifications/**', (route) => {
    if (route.request().method() !== 'GET') return route.fulfill({ status: 204 })
    return json(route, { items, unread_count: items.filter((i) => i.unread).length, enabled: true })
  })
}


test.describe('UEP-41 screenshots', () => {
  test.skip(!out, 'set UEP41_CAPTURE_DIR to take them')
  test.use({ viewport: { width: 1366, height: 768 } })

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

})
