/**
 * The UEP app registry: the one place an app or an app page is declared.
 *
 * The launcher, Home's Apps panel and every app rail are generated from this
 * list, filtered by the signed-in user's features (GET /me/access, UEP-25).
 * Adding an app or a page is an entry here and a route in App.jsx; the shell
 * itself never changes. See docs/design/navigation.md.
 *
 * `need` names the feature an app or page needs, as lib/access.js `meets`
 * reads it: 'explorer', ['mojri_upload', 'edit'], or a function of the user.
 * Navigation asks for the *offered* answer, so a feature granted URL-only
 * (hidden in menus) is not listed. Features decide nothing here: every
 * endpoint re-checks them server-side.
 */
import { FEATURE as F, meets } from '../lib/access'
import { canOpenMonthlyPlan } from '../lib/roles'
import { TODAY_NEED } from './adminToday'

/** Admin's pages that hold more than one feature (UEP-84); App.jsx guards
 * the routes with the same. */
export const PEOPLE_NEED = { any: [F.USERS, F.PROVINCE_ASSIGNMENTS, F.ACCESS] }
export const DATA_NEED = {
  any: [[F.CPM_IMPORT, 'edit'], [F.MOJRI_UPLOAD, 'edit'], [F.BUDGET_SOURCES, 'edit'], F.DATA_IMPORT, F.IMPORT_HISTORY, F.MOJRI_TEMPLATE],
}
export const SYSTEM_NEED = { any: [F.SYSTEM_HEALTH, F.AUDIT_LOG] }

/**
 * @typedef {'rollout' | 'planning' | 'insights' | 'platform'} AppGroup
 * @typedef {import('../components/icons').IconName} IconName
 *
 * @typedef {object} AppPage
 * @property {string} id
 * @property {string} label
 * @property {string} route      Path, optionally with the query that selects a tab.
 * @property {*} [need]         What it needs (lib/access.js meets); absent: everyone who sees the app.
 * @property {boolean} [exact]   Its route is not also the page of the addresses under it.
 * @property {boolean} [adminDuplicate] Also in the Admin app: listed here only when the Admin app is not.
 * @property {boolean} [computerOnly] A report a phone does not list: it has no phone page.
 * @property {string[]} [also]  Other routes that make this page the active one,
 *                               matched on their path and exact `tab` (the
 *                               pipeline's steps and loops; see UEP-06 §1).
 * @property {string} [description] One line, where a page is listed as an app (the region landing's Apps panel).
 * @property {string} [section] Rail group caption (UEP-14: Health check, Drive test, …).
 * @property {IconName} [icon]   Its line icon, the same in the side bar, the rail, the launcher and the search.
 * @property {string[]} [mutedQueues] Queues that are somebody else's work: their count is grey.
 * @property {string} [tile]     CSS custom property for the rail item's colour tile.
 * @property {string[] | '*'} [queues] Home queue keys ('*' for all of them) whose counts make its pending
 *                               count (the count query). Read from GET /me/home,
 *                               so a rail count always equals Home's.
 *
 * @typedef {object} AppDef
 * @property {string} id
 * @property {string} name
 * @property {string} description  One line.
 * @property {IconName} icon       Its line icon, where the two-tone one (AppGlyph) is not drawn.
 * @property {string} color        CSS custom property for the tile.
 * @property {string} [tint]       CSS custom property for a card header.
 * @property {AppGroup} group
 * @property {*} [need]           What the app needs; absent: shown when any page is.
 * @property {AppPage[]} pages
 */

/** @type {{ id: AppGroup, label: string }[]} */
export const APP_GROUPS = [
  { id: 'rollout', label: 'Rollout' },
  { id: 'planning', label: 'Planning' },
  { id: 'insights', label: 'Insights' },
  { id: 'platform', label: 'Platform' },
]

/** Home is not an app; the launcher shows it first, from here. */
export const HOME_APP = Object.freeze({
  id: 'home',
  name: 'Home',
  description: 'Your work at a glance',
  icon: 'home',
  color: '--uep-app-home',
  route: '/home',
})

/** What the pages of Insights answer: their captions in its side bar. */
const HOW_FAR = 'How far are we?'
const WHAT_IS_STUCK = 'What is stuck?'
const WHO_DELIVERS = 'Who delivers?'

/** @type {readonly AppDef[]} */
export const APPS = Object.freeze([
  {
    // Every site and village in scope, and each site's record page under it
    // (UEP-13 §3.12). One page, so the shell shows no rail.
    id: 'explorer',
    name: 'Explorer',
    description: 'Every site and village and its full record',
    icon: 'search--locate',
    color: '--uep-app-explorer',
    group: 'rollout',
    need: F.EXPLORER,
    pages: [{ id: 'explorer', label: 'Explorer', route: '/explorer' }],
  },
  {
    id: 'drive-test',
    name: 'Drive test',
    description: 'Health checks and drive tests per site',
    icon: 'connection-signal',
    color: '--uep-app-drive-test',
    tint: '--uep-app-drive-test-tint',
    group: 'rollout',
    // No Dashboard here (UEP-11): the Drive Test dashboard lives under
    // Insights › Dashboards, so the app opens on its first queue.
    //
    // UEP-83: the staff side bar runs Health check (Assign, Results), Drive
    // test (Assign, Review, Submissions) and Exceptions (Problematic, History);
    // a contractor has one group, Your work. `also` keeps the right item marked
    // while an older address is on its way to its new one (lib/dtAppAddress.js).
    pages: [
      { id: 'hc-check', section: 'Your work', label: 'Health check', route: '/my-health-check', need: F.MY_HEALTH_CHECK, queues: ['hc_submit'], icon: 'check-list', tile: '--uep-accent' },
      {
        id: 'hc-assign', section: 'Health check', label: 'Assign', route: '/health-check?tab=assign', need: F.HC_ASSIGN, queues: ['hc_assign'],
        icon: 'assign', tile: '--uep-accent',
        also: ['/health-check', '/health-check?tab=pool', '/health-check?tab=basket'],
      },
      {
        id: 'hc-checks', section: 'Health check', label: 'Results', route: '/health-check?tab=checks', need: F.HC_RESULTS, queues: ['hc_review'],
        icon: 'check-list', tile: '--uep-accent',
        also: ['/health-check?tab=running', '/health-check?tab=review', '/health-check?tab=results'],
      },
      {
        id: 'dt-assign', section: 'Drive test', label: 'Assign', route: '/drive-test?tab=assign', need: F.DT_ASSIGNMENT, queues: ['dt_assign'],
        icon: 'assign', tile: '--uep-app-drive-test',
        also: ['/drive-test', '/drive-test?tab=assignment'],
      },
      {
        id: 'dt-tests', section: 'Drive test', label: 'Review', route: '/drive-test?tab=tests', need: F.DT_REVIEW, queues: ['dt_review'],
        icon: 'tests', tile: '--uep-app-drive-test',
        also: ['/drive-test?tab=in-progress', '/drive-test?tab=review', '/drive-test?tab=sent-back'],
      },
      // UEP-21: DT-done villages go to ICT HQ from here, the step after the
      // test. The count is Home's submit_to_ict queue, which only the PM and
      // the owner coordinator have.
      {
        id: 'submissions', section: 'Drive test', label: 'Submissions', route: '/submissions', need: F.SUBMISSIONS, queues: ['submit_to_ict'],
        icon: 'submit', tile: '--uep-app-drive-test',
      },
      {
        id: 'remediation', section: 'Exceptions', label: 'Problematic', route: '/health-check?tab=remediation', need: F.HC_PROBLEMATIC, queues: ['hc_reroutes'],
        icon: 'basket', tile: '--uep-app-monthly-plan',
        also: ['/health-check?tab=reroutes'],
      },
      {
        id: 'history', section: 'Exceptions', label: 'History', route: '/drive-test?tab=history', need: F.DT_HISTORY,
        icon: 'history', tile: '--uep-app-data',
        also: ['/health-check?tab=history', '/drive-test?tab=done'],
      },
      { id: 'in-progress', section: 'Your work', label: 'Drive tests', route: '/my-drive-tests', need: F.MY_DRIVE_TESTS, queues: ['dt_todo', 'dt_redo'], icon: 'tests', tile: '--uep-app-drive-test' },
      { id: 'my-submissions', section: 'Your work', label: 'Submissions', route: '/my-submissions', need: F.MY_SUBMISSIONS, icon: 'submit', tile: '--uep-app-drive-test' },
      // A fix is health-check remediation, so it lives here. A category owner
      // sees this page and no other in the rail.
      { id: 'fixes', label: 'Fix queue', route: '/my-fix-queue', need: F.FIX_QUEUE, queues: ['hc_fixes'], icon: 'basket', tile: '--uep-app-monthly-plan' },
    ],
  },
  {
    id: 'acceptance',
    name: 'Acceptance',
    description: 'ICT and CRA acceptance per village',
    icon: 'certificate--check',
    color: '--uep-app-acceptance',
    tint: '--uep-app-acceptance-tint',
    group: 'rollout',
    pages: [
      // UEP-32, named results by UEP-82: ICT and CRA are separate pages, each counting
      // its authority's open villages not in validation (UEP-37). Staff read
      // Pending ICT/CRA, in grey: that is the contractors' work. Basket teams have no results page: they work My basket.
      {
        id: 'ict-filing', section: 'Results', label: 'ICT results', route: '/filing/ict', need: F.ICT_RESULTS,
        queues: ['ict_pending', 'ict_case_filing'], mutedQueues: ['ict_pending'], icon: 'edit', tile: '--uep-ict',
        also: ['/filing', '/filing/ict/letter', '/my-work'],
      },
      {
        id: 'cra-filing', section: 'Results', label: 'CRA results', route: '/filing/cra', need: F.CRA_RESULTS,
        queues: ['cra_pending', 'cra_case_filing'], mutedQueues: ['cra_pending'], icon: 'edit', tile: '--uep-cra',
        also: ['/filing/cra/letter'],
      },
      { id: 'my-basket', label: 'My basket', route: '/acceptance/basket', need: F.MY_BASKET, queues: ['case_team_basket'], icon: 'tray', tile: '--uep-app-acceptance' },
      { id: 'ict-validation', section: 'Validation', label: 'ICT validation', route: '/validation/ict', need: F.ICT_VALIDATION, queues: ['ict_to_validate'], icon: 'seal', tile: '--uep-ict' },
      { id: 'cra-validation', section: 'Validation', label: 'CRA validation', route: '/validation/cra', need: F.CRA_VALIDATION, queues: ['cra_to_validate'], icon: 'seal', tile: '--uep-cra' },
    ],
  },
  {
    id: 'monthly-plan',
    name: 'Monthly plan',
    description: 'Internal and contractor PIP',
    icon: 'calendar',
    color: '--uep-app-monthly-plan',
    tint: '--uep-app-monthly-plan-tint',
    group: 'planning',
    need: canOpenMonthlyPlan,
    pages: [
      // Next month is the page's default (no ?tab=): the PM's board, and a
      // coordinator's or contractor's own numbers. Old tabs still land on it.
      { id: 'plans', label: 'Next month', route: '/monthly-plan', queues: ['plans_approve', 'pip_answer', 'plan_submit'], also: ['/monthly-plan?tab=plans', '/monthly-plan?tab=approvals', '/monthly-plan?tab=internal'], icon: 'calendar' },
      { id: 'run', label: 'This month', route: '/monthly-plan?tab=run', need: F.MONTHLY_PLAN_QUEUE, icon: 'clock' },
      { id: 'history', label: 'History', route: '/monthly-plan?tab=history', need: F.INTERNAL_PIP, icon: 'history' },
    ],
  },
  {
    id: 'insights',
    name: 'Insights',
    description: 'Dashboards, performance and gaps',
    icon: 'chart--column',
    color: '--uep-app-insights',
    group: 'insights',
    // No app-level list: each page names its roles, so a role with none of
    // them (Admin, the problem-category owners) has no Insights at all.
    // UEP-48: a flat list. Roles performance's tabs are pages of their own;
    // Acceptance baskets is gone (Status › Who holds it answers it); Exports
    // moved to Data › Province owners.
    // UEP-101: each page stands under the question it answers (`section`) and
    // says in a few words what it shows (`line`).
    pages: [
      { id: 'dashboards', section: HOW_FAR, label: 'Drive test', line: 'Tested and waiting', route: '/reports/drive-test', also: ['/drive-test/sites'], need: F.INSIGHTS_DRIVE_TEST, icon: 'drive-test' },
      { id: 'acceptance-dashboard', section: HOW_FAR, label: 'Acceptance', line: 'ICT and CRA results', route: '/reports/acceptance', need: F.INSIGHTS_ACCEPTANCE, icon: 'acceptance' },
      { id: 'map', section: HOW_FAR, label: 'Map', line: 'Every province', route: '/reports/map', need: F.INSIGHTS_MAP, icon: 'map', description: 'ICT and CRA approval on the map' },
      { id: 'budget', section: HOW_FAR, label: 'Budget', line: 'Given and used', route: '/reports/budget', need: F.INSIGHTS_BUDGET, icon: 'budget', description: 'Allocated budget against assigned, used, accepted and depreciated' },
      { id: 'status', section: WHAT_IS_STUCK, label: 'Status', line: 'Why villages wait', route: '/reports/status', need: F.INSIGHTS_STATUS, icon: 'status', description: 'Why the rest is not done, and who holds it' },
      { id: 'gaps', section: WHAT_IS_STUCK, label: 'Lifecycle gaps', line: 'Missing approvals', route: '/reports/gaps', need: F.LIFECYCLE_GAPS, icon: 'gaps', description: 'Where approvals are still waiting' },
      { id: 'contractors', section: WHO_DELIVERS, label: 'Contractors', line: 'Progress, late work', route: '/reports/contractors', need: F.INSIGHTS_CONTRACTORS, icon: 'contractors', computerOnly: true, description: 'Progress, late work and months of each contractor' },
      { id: 'ranking', section: WHO_DELIVERS, label: 'Ranking', line: 'Highest and lowest', route: '/reports/ranking', need: F.INSIGHTS_RANKING, icon: 'ranking', description: 'Quantity, percentage and grade, league by league' },
      { id: 'activity', section: WHO_DELIVERS, label: 'Activity', line: 'Work done each day', route: '/reports/activity', need: F.INSIGHTS_ACTIVITY, icon: 'activity', description: 'The work done, day by day' },
    ],
  },
  {
    id: 'data',
    name: 'Data',
    description: 'Imports and reconciliation',
    icon: 'data--base',
    color: '--uep-app-data',
    group: 'platform',
    pages: [
      // UEP-84: the Data page takes every file. It, and the pages below, are
      // PM's and Viewer's way in to Admin's pages; whoever has the Admin app
      // finds them there instead.
      { id: 'files', label: 'Files', route: '/admin/data', need: DATA_NEED, adminDuplicate: true, icon: 'upload' },
      { id: 'cpm-validate', label: 'CPM changes', route: '/admin', exact: true, need: TODAY_NEED, queues: ['cpm_changes'], adminDuplicate: true, icon: 'compare' },
      { id: 'sla-policies', label: 'SLA', route: '/admin/sla', need: F.SLA_POLICIES, adminDuplicate: true, icon: 'timer' },
      { id: 'province-assignments', label: 'Provinces', route: '/admin/people?view=provinces', need: F.PROVINCE_ASSIGNMENTS, adminDuplicate: true, icon: 'pin' },
      { id: 'contractors', label: 'Contractors', route: '/admin/contractors', need: F.CONTRACTORS, adminDuplicate: true, icon: 'buildings' },
      { id: 'access', label: 'Access', route: '/admin/people?view=access', need: F.ACCESS, adminDuplicate: true, icon: 'lock' },
      { id: 'reasons', label: 'Reasons', route: '/admin/reasons', need: F.REASONS, adminDuplicate: true, icon: 'comment' },
      { id: 'system-health', label: 'System', route: '/admin/system', need: SYSTEM_NEED, adminDuplicate: true, icon: 'pulse' },
      // UEP-48: PM and Viewer read Admin › User activity from here, as they
      // do Access and System health.
      { id: 'user-activity', label: 'User activity', route: '/admin/activity', need: F.USER_ACTIVITY, adminDuplicate: true, icon: 'activity' },
    ],
  },
  {
    id: 'admin',
    name: 'Admin',
    description: 'Users, reference data and settings',
    icon: 'settings',
    color: '--uep-app-admin',
    group: 'platform',
    // The Admin app is for whoever administers something; the pages PM and
    // Viewer have are listed under Data.
    need: { any: [F.ADMIN_OVERVIEW, F.USERS, [F.CPM_IMPORT, 'edit'], F.PROBLEM_CATEGORIES, F.AUDIT_LOG] },
    pages: [
      { id: 'today', label: 'Today', route: '/admin', exact: true, need: TODAY_NEED, queues: ['admin_today'], icon: 'check-list' },
      { id: 'people', label: 'People', route: '/admin/people', need: PEOPLE_NEED, icon: 'users' },
      { id: 'contractors', label: 'Contractors', route: '/admin/contractors', need: F.CONTRACTORS, icon: 'buildings' },
      { id: 'sla', label: 'SLA', route: '/admin/sla', need: F.SLA_POLICIES, icon: 'timer' },
      { id: 'problems', label: 'Problem categories', route: '/admin/problem-categories', need: F.PROBLEM_CATEGORIES, icon: 'tools' },
      { id: 'reasons', label: 'Reasons', route: '/admin/reasons', need: F.REASONS, icon: 'comment' },
      { id: 'files', label: 'Data', route: '/admin/data', need: DATA_NEED, icon: 'upload' },
      { id: 'sign-in-page', label: 'Sign-in page', route: '/admin/sign-in-page', need: F.SIGNIN_SETTINGS, icon: 'sign-in' },
      { id: 'system', label: 'System', route: '/admin/system', need: SYSTEM_NEED, icon: 'pulse' },
    ],
  },
])

const offered = (need, user) => meets(user, need, { offered: true })

/** The apps this user may open, each with only the pages they may open. Pass
 * the signed-in user (with `access` from GET /me/access). */
export function appsFor(user) {
  const apps = APPS.filter((app) => offered(app.need, user))
    .map((app) => ({ ...app, pages: app.pages.filter((p) => offered(p.need, user)) }))
    .filter((app) => app.pages.length > 0)
  // A page that is also in the Admin app is listed under Data only for someone who has no Admin app.
  const adminRoutes = new Set((apps.find((x) => x.id === 'admin')?.pages || []).map((p) => splitRoute(p.route).path))
  return apps
    .map((app) => (app.id === 'admin' ? app : {
      ...app, pages: app.pages.filter((p) => !(p.adminDuplicate && adminRoutes.has(splitRoute(p.route).path))),
    }))
    .filter((app) => app.pages.length > 0)
}

/** The user's apps by group, empty groups left out. */
export function appGroupsFor(user) {
  const apps = appsFor(user)
  return APP_GROUPS.map((g) => ({ ...g, apps: apps.filter((x) => x.group === g.id) })).filter(
    (g) => g.apps.length > 0,
  )
}

function splitRoute(route) {
  const [path, query = ''] = route.split('?')
  return { path, params: new URLSearchParams(query) }
}

/** How well a page's route matches a location: -1 for no match, otherwise
 * the number of its query params the location carries (more is closer). */
function matchScore({ route, exact }, pathname, search) {
  const { path, params } = splitRoute(route)
  if (pathname !== path && (exact || !pathname.startsWith(`${path}/`))) return -1
  const here = new URLSearchParams(search)
  let score = 0
  for (const [k, v] of params) {
    if (here.get(k) !== v) return -1
    score += 1
  }
  return score
}

/** An `also` route matches on its path and on exactly its `tab` (none when it
 * names none), scoring as a page route with a tab does. */
function aliasScore(route, pathname, search) {
  const { path, params } = splitRoute(route)
  if (pathname !== path) return -1
  return new URLSearchParams(search).get('tab') === params.get('tab') ? 1 : -1
}

/** The app and page a location belongs to, among this role's apps.
 *
 * Some pages live in more than one app (the dashboards are in their own app
 * and in Insights), so a URL alone cannot say which app is open. `preferAppId`
 * names the app the user opened; it wins a tie, so its rail stays. */
export function locate(apps, pathname, search = '', preferAppId = null) {
  let best = { app: null, page: null, score: -1 }
  for (const app of apps) {
    for (const page of app.pages) {
      const score = Math.max(
        matchScore(page, pathname, search),
        ...(page.also || []).map((r) => aliasScore(r, pathname, search)),
      )
      const preferred = score >= 0 && score === best.score && app.id === preferAppId && best.app?.id !== preferAppId
      if (score > best.score || preferred) best = { app, page, score }
    }
  }
  return { app: best.app, page: best.page }
}

/** Router `state` for a link that opens an app's page, so the shell keeps
 * that app when the page is shared with another. */
export const appState = (app) => ({ app: app.id })

const homeTickets = (home) => [
  ...(home?.groups || []).flatMap((group) => group.tickets),
  // Rail-only queues (UEP-16): a page's own number, on no Home card.
  ...(home?.rail_tickets || []),
]

/** Pending counts per Home queue key, from a GET /me/home response. */
export function queueCounts(home) {
  const counts = {}
  for (const t of homeTickets(home)) counts[t.queue_key] = t.count
  return counts
}

/** Late counts per Home queue key: a page header's "· N late". */
export function queueLate(home) {
  const late = {}
  for (const t of homeTickets(home)) late[t.queue_key] = t.late || 0
  return late
}

/** A page's pending count, or null when it has no count query. */
export function pageCount(page, counts) {
  if (!page.queues) return null
  if (page.queues === '*') return Object.values(counts).reduce((a, b) => a + b, 0)
  return page.queues.reduce((sum, key) => sum + (counts[key] || 0), 0)
}

/** An app's pending count: its all-work page's, or the sum of its pages'. */
export function appCount(app, counts) {
  const all = app.pages.find((p) => p.queues === '*')
  if (all) return pageCount(all, counts)
  return app.pages.reduce((sum, p) => sum + (pageCount(p, counts) || 0), 0)
}

/** Where an app opens: its first page. */
export const appRoute = (app) => app.route || app.pages[0].route
