// UEP-50 before/after screenshots for the PR: every Insights page, light and
// dark, at 1366×768, with the page-scroll measured. Skipped in a normal run:
//   UEP50_CAPTURE_DIR=<out-dir> npx playwright test e2e/captureUep50.spec.js --trace off
import { expect, test } from '@playwright/test'
import * as D from './daybookFixtures.js'
import { rankingDrill, rankingPayload } from './rankingFixtures.js'
import { signIn } from './mockApi.js'

const out = process.env.UEP50_CAPTURE_DIR
const PAGES = [
  ['drive-test', '/reports/drive-test'],
  ['acceptance', '/reports/acceptance'],
  ['status-why', '/reports/status'],
  ['status-holders', '/reports/status?tab=holders'],
  ['status-national', '/reports/status?tab=national'],
  ['map-ict', '/reports/map'],
  ['map-cra', '/reports/map?tab=cra'],
  ['daybook', '/reports/daybook'],
  ['ranking', '/reports/ranking?step=9'],
  ['month-book', '/reports/month-book'],
  ['lifecycle-gaps', '/reports/gaps'],
  ['user-activity', '/admin/activity'],
]

const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function serveExtras(page) {
  await page.route('**/api/v1/kpi/daybook/**', (route) => {
    const url = route.request().url()
    const p = new URL(url).pathname
    if (p.endsWith('/summary')) return json(route, D.summary(url))
    if (p.endsWith('/feed/new')) return json(route, D.feedNew())
    if (p.endsWith('/feed')) return json(route, D.feed())
    return json(route, D.drill())
  })
  await page.route('**/api/v1/kpi/ranking**', (route) => (
    new URL(route.request().url()).pathname.endsWith('/drill')
      ? json(route, rankingDrill()) : json(route, rankingPayload({ canEdit: true }))
  ))
}

test.skip(!out, 'set UEP50_CAPTURE_DIR to take the screenshots')
test.use({ viewport: { width: 1366, height: 768 } })

for (const theme of ['light', 'dark']) {
  for (const [name, path] of PAGES) {
    test(`${name} ${theme}`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('uep-theme', t), theme)
      await signIn(page)
      await serveExtras(page)
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1500)
      const scroll = await page.evaluate(() => document.scrollingElement.scrollHeight - window.innerHeight)
      console.log(`${name} ${theme} page overflow ${scroll}px`)
      await page.screenshot({ path: `${out}/${name}-${theme}.png` })
      expect(scroll).toBeGreaterThanOrEqual(0)
    })
  }
}
