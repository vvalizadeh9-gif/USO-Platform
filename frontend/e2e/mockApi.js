// Serves the API from fixtures, so the layout tests need no backend. Any
// endpoint not listed answers an empty list: a page that reads something new
// still renders, and a test that cares about it adds it here. A route may be
// a function of the request URL, for an answer that depends on its query.
import * as F from './fixtures.js'
import * as W from './workFixtures.js'
import * as FX from './fixFixtures.js'
import * as ASG from './assignFixtures.js'
import * as DTA from './dtAppFixtures.js'
import { villagesXlsx } from './xlsx.js'
import { pipBoard } from './pipServer.js'
import { rpArea, rpMonth } from './rolesFixtures.js'
import * as ST from './statusFixtures.js'
import * as INS from './insightsFixtures.js'
import * as UA from './userActivityFixtures.js'
import { explorerHistory, explorerSite, explorerSites, letterEmail, letterSheet } from './explorerFixtures.js'
import * as SB from './submissionsFixtures.js'
import { accxDashboard, accxDrillFor, accxProgress, accxVillages } from './accxFixtures.js'
import { dtxDrill, dtxFor } from './dtxFixtures.js'
import { AcceptanceServer } from './acceptanceFixtures.js'
import { correction } from '../src/pages/explorer/correct/fixtures.js'
import { FILTER_OPTIONS, siteVillages } from '../src/pages/explorer/fixtures.js'
import { readFileSync } from 'node:fs'

// UEP-25: what the signed-in user may use, as GET /me/access answers it --
// the role's day-one grants from the seed fixture, unless the test user
// carries its own `access` (a role made in Admin › Access, an exception).
const MATRIX = JSON.parse(readFileSync(new URL('../src/lib/accessMatrix.json', import.meta.url), 'utf8'))

export function seededAccess(roleName) {
  const features = {}
  const hidden = []
  for (const [key, area] of Object.entries(MATRIX.areas)) {
    if (area.offered.includes(roleName)) features[key] = 'view'
    else if (area.direct.includes(roleName)) { features[key] = 'view'; hidden.push(key) }
  }
  for (const [key, f] of Object.entries(MATRIX.features)) {
    if (f.edit.includes(roleName)) features[key] = 'edit'
    else if (f.view.includes(roleName)) features[key] = 'view'
    else continue
    if (f.hidden.includes(roleName)) hidden.push(key)
  }
  return {
    features, hidden_in_menus: hidden, exceptions: [],
    landing: MATRIX.landings[roleName] || 'standard', role: roleName,
    data_scope_type: MATRIX.data_scope[roleName] || 'none',
  }
}

const ROUTES = {
  '/auth/me': F.PM,
  '/home/summary': F.homeSummaryPm,
  '/me/home': F.homeSummaryPm,
  '/drive-test/overview': F.dtOverview,
  '/drive-test/dashboard': dtxFor,
  '/drive-test/dashboard/drill': dtxDrill,
  '/drive-test/plan-delivery': F.dtPlan,
  '/drive-test/trend': F.dtTrend,
  '/drive-test/flow': F.dtFlow,
  '/pip/overview': F.pipOverview,
  '/pip/board': (url, user) => pipBoard().read(url, user),
  '/pip/scorecard': F.pipScorecard,
  '/assignment-owner/name': ASG.ownerName,
  '/hc/basket': W.hcBasket,
  '/hc/queues/in-progress': W.hcInProgress,
  '/hc/queues/dt-assignment': W.dtAssignment,
  '/hc/queues/dt-in-progress': W.dtInProgress,
  '/reference/contractors': F.contractors,
  '/kpi/lenses': F.kpiLenses,
  '/kpi/rollout/subscription': { subscribed: false },
  '/kpi/month': rpMonth,
  '/kpi/area': rpArea,
  '/gaps/overview': F.gapsOverview,
  '/gaps/villages': F.gapVillages,
  '/gaps/map': INS.rankedMap(),
  '/acceptance/overview': F.accOverview,
  '/acceptance/progress': accxProgress,
  '/acceptance/dashboard': accxDashboard,
  '/acceptance/dashboard/drill': accxDrillFor,
  '/acceptance/dashboard/villages': accxVillages,
  '/reference/provinces': [],
  '/drive-test/pipeline/summary': W.pipelineSummary,
  '/hc/contractors/load': W.contractorLoad,
  '/drive-test/contractors/load': W.contractorLoad,
  '/reasons/dt-send-back': W.pickerReasons('dt-send-back'),
  '/reasons/validation-return': W.pickerReasons('validation-return'),
  '/admin/reasons/dt-send-back': W.reasonsAdmin['dt-send-back'],
  '/admin/reasons/validation-return': W.reasonsAdmin['validation-return'],
  '/admin/rejection-categories': W.rejectionCategoriesAdmin,
  '/hc/results': W.hcResults,
  '/hc/queues/dt-review': W.dtReview,
  '/hc/queues/remediations': W.remediations,
  '/hc/queues/remediations/history': FX.problemHistory,
  '/hc/my/fixes': FX.myFixes,
  '/hc/my/fixes/home': FX.fixHome,
  '/hc/my/fixes/history': FX.teamHistory,
  '/assignments/drive-tests/mine': DTA.myBatches,
  '/assignments/drive-tests/repeat': FX.repeatTests,
  '/hc/batches': W.hcBatches,
  '/hc/assignments': W.hcAssignments,
  '/assignments/drive-tests': ASG.driveTestBatches,
  '/admin/contractors': W.adminContractors,
  '/hc/my/assignments': W.myAssignments,
  '/drive-test/tests': DTA.driveTests,
  '/drive-tests/my/queue': DTA.myQueue,
  '/drive-tests/my/counts': DTA.myCounts,
  '/hc/sites/history': DTA.siteHistory,
  '/reference/problem-categories': DTA.problemCategories,
  '/submissions/cpm-only': SB.cpmOnly(),
  '/submissions/mine': DTA.mySubmissions,
  '/submissions/share': SB.share(),
  '/work-items': W.workItems,
  '/work-items/counts': W.workItemCounts,
  '/explorer/sites': explorerSites,
  '/explorer/sites/filters': FILTER_OPTIONS,
  '/explorer/corrections': correction(),
  '/search': F.searchResults,
  '/submissions/summary': SB.summary(),
  '/submissions/ready': SB.ready(),
  '/submissions/batches': SB.batches(),
  '/submissions/follow-up': SB.followUp(),
  '/submissions/villages': SB.yourVillages(),
}

// Endpoints answered late, on purpose: the dashboard's side cards arriving
// after the trend chart is the order that exposed the chart fitting itself
// only once. Every page must lay out right whatever order its reads land in.
const LATE = { '/drive-test/overview': 400, '/drive-test/plan-delivery': 250, '/drive-test/trend': 250 }

// Paths with an id in them, answered by a function of the URL and the
// signed-in user's view.
const PATTERNS = [
  [/^\/assignments\/with-contractors$/, (url) => ASG.heldSites(new URL(url).searchParams.get('process'))],
  [/^\/explorer\/sites\/\d+\/villages$/, () => siteVillages(3)],
  [/^\/explorer\/sites\/\d+$/, explorerSite],
  [/^\/explorer\/sites\/\d+\/history$/, explorerHistory],
  [/^\/hc\/fixes\/\d+\/journey$/, () => FX.journey],
  [/^\/explorer\/sites\/\d+\/letters\/files\/\d+\/sheet$/, () => letterSheet],
  [/^\/explorer\/sites\/\d+\/letters\/files\/\d+\/email$/, () => letterEmail],
  [/^\/submissions\/batches\/\d+$/, (url) => SB.batch(Number(url.split('/').pop()))],
  [/^\/hc\/sites\/\d+\/card$/, DTA.siteCard],
  [/^\/hc\/sites\/\d+\/history$/, () => DTA.siteEvents],
  [/^\/hc\/assignments\/\d+$/, (url) => W.hcAssignmentDetail(Number(url.split('/').pop()))],
  [/^\/hc\/batches\/\d+$/, (url) => W.hcBatchDetail(Number(url.split('/').pop()))],
  [/^\/kpi\/status$/, ST.status],
  [/^\/kpi\/status\/holders$/, ST.holders],
  [/^\/kpi\/status\/national$/, ST.national],
  [/^\/kpi\/status\/panel$/, ST.panel],
  [/^\/kpi\/status\/panel\/villages$/, ST.panelVillages],
  [/^\/admin\/activity\/summary$/, UA.summary],
  [/^\/admin\/activity\/feed$/, UA.feed],
  [/^\/kpi\/status\/drill$/, ST.rpStatusDrill],
  [/^\/me\/queues\/[^/]+\/items$/, (url) => F.queueItems(url)],
]

const viewOf = (user) => (user.role.name === 'Contractor' ? 'contractor' : 'staff')

/**
 * @param {object} [user]
 * @param {{ acceptance?: AcceptanceServer }} [options]  Pass one server to several
 *   pages, so what one person does with a village the next one sees.
 */
export async function signIn(page, user = F.PM, { acceptance = new AcceptanceServer() } = {}) {
  await page.addInitScript((u) => {
    localStorage.setItem('uep_user', JSON.stringify(u))
  }, user)
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    // UEP-27: a Home list's export (a real .xlsx, so the download completes).
    if (/^\/me\/(queues\/[^/]+\/export|home\/export)\.xlsx$/.test(path)) {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers: { 'content-disposition': 'attachment; filename="UEP_DT-assignment_26-Nov-2026.xlsx"' },
        body: villagesXlsx(3),
      })
    }
    if (path === '/drive-test/dashboard/drill/export' || path === '/drive-test/export') {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers: { 'content-disposition': 'attachment; filename="UEP_dt-sites.xlsx"' },
        body: villagesXlsx(120),
      })
    }
    if (path === '/acceptance/dashboard/export') {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers: { 'content-disposition': 'attachment; filename="UEP_acceptance-villages.xlsx"' },
        body: villagesXlsx(230),
      })
    }
    if (path === '/kpi/status.xlsx' || path === '/kpi/status/panel/villages.xlsx') {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers: { 'content-disposition': 'attachment; filename="UEP_status-villages.xlsx"' },
        body: villagesXlsx(60),
      })
    }
    if (path === '/gaps/export.xlsx') {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers: { 'content-disposition': 'attachment; filename="UEP-Lifecycle-gaps-1405-10-01.xlsx"' },
        body: villagesXlsx(60),
      })
    }
    if (path === '/gaps/map/export.xlsx') {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers: { 'content-disposition': 'attachment; filename="UEP-Map-2026-12-22.xlsx"' },
        body: villagesXlsx(60),
      })
    }
    if (path === '/gaps/villages.xlsx') {
      const count = F.exportCount(route.request().url())
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers: { 'content-disposition': `attachment; filename="uep-export-${count}.xlsx"` },
        body: villagesXlsx(count),
      })
    }
    const url = route.request().url()
    const answer = acceptance.answer(route.request().method(), url, () => route.request().postDataJSON(), user)
    if (answer) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer.body) })
    const pattern = PATTERNS.find(([re]) => re.test(path))
    if (pattern) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(pattern[1](url, viewOf(user))) })
    }
    if (path === '/me/access') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user.access || seededAccess(user.role.name)) })
    }
    if (path === '/auth/me') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) })
    }
    if (path === '/acceptance/scans') {
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ scan_id: 'scan-token', filename: 'letter.pdf', content_type: 'application/pdf', size_bytes: 10, expires_at: '2030-01-01T00:00:00Z' }) })
    }
    if (/^\/work-items\/\d+\/villages\/\d+\/report$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DTA.checkOf()) })
    }
    if (/^\/work-items\/\d+\/site-zip\/parts$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ part: 'a'.repeat(64) }) })
    }
    const zipped = /^\/work-items\/(\d+)\/site-zip$/.exec(path)
    if (zipped) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DTA.siteZipOf(Number(zipped[1]))) })
    }
    const entry = path in ROUTES ? ROUTES[path] : []
    const body = typeof entry === 'function' ? entry(route.request().url(), user) : entry
    if (LATE[path]) await new Promise((r) => setTimeout(r, LATE[path]))
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
}
