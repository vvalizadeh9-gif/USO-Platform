// The API of every page the phone has (UEP-93), on top of mockApi: the pages
// that read their figures from fixtures of their own, and each role's Home.
import { budgetSample, budgetSources } from '../src/test/budgetSample.js'
import * as ACT from './activityFixtures.js'
import * as F from './fixtures.js'
import { HOME_ROLES, PROBLEM_OWNERS, REGIONAL_MANAGER, problemOwnerHome, serveHome } from './homeRoles.js'
import { signIn } from './mockApi.js'
import * as RANK from './rankingFixtures.js'
import { ROLLOUT } from './rolloutFixtures.js'
import { staffLenses } from './statusFixtures.js'

const person = (id, username, name, role) => ({ id, username, full_name: name, role: { name: role }, must_change_password: false })
const homeOf = (role) => HOME_ROLES.find(([name]) => name === role)

/** [name, user, GET /me/home] of every role that has a phone. */
export const PHONE_ROLES = [
  ['pm', F.PM, F.homeSummaryPm],
  ['coordinator', homeOf('coordinator')[1], homeOf('coordinator')[2]],
  ['contractor', F.CONTRACTOR, homeOf('contractor')[2]],
  ['regional-manager', REGIONAL_MANAGER, homeOf('regional-manager')[2]],
  ['viewer', person(4, 'viewer', 'Viewer', 'Viewer'), F.homeSummaryPm],
  ...PROBLEM_OWNERS.map(([role, user]) => [role, user, problemOwnerHome(role)]),
  ['CpgPso', person(9, 'cpgpso', 'Nima Rahimi', 'CpgPso'), problemOwnerHome('CpgPso')],
]
/** Admin works on the computer; the phone has their one report. */
const ADMIN_ROLE = ['admin', person(10, 'admin', 'Administrator', 'Admin'), F.homeSummaryPm]
export const roleOf = (name) => [...PHONE_ROLES, ADMIN_ROLE].find(([key]) => key === name)

/** Signs in on a phone; `errors` collects what the page throws. */
export async function signInPhone(page, name = 'pm') {
  const [, user, home] = roleOf(name), errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await signIn(page, user)
  await serveHome(page, home)
  const answer = (path, json) => page.route(path, (route) => {
    const url = new URL(route.request().url())
    return url.pathname.includes('.xlsx') ? route.fallback() : route.fulfill({ json: typeof json === 'function' ? json(url) : json })
  })
  const own = (url) => { if (name === 'contractor') url.searchParams.set('own', '1'); return url }
  await answer('**/api/v1/kpi/daybook/**', (url) => ({ summary: ACT.summary, feed: ACT.feed, new: ACT.feedNew })[url.pathname.split('/').pop()](own(url)))
  await answer('**/api/v1/kpi/ranking/grade**', (url) => (url.pathname.endsWith('/person') ? RANK.person : RANK.board)(url))
  await answer(/\/api\/v1\/budget(\?.*)?$/, budgetSample())
  await answer('**/api/v1/budget/sources', budgetSources())
  await answer('**/api/v1/kpi/rollout', ROLLOUT)
  await answer('**/api/v1/kpi/lenses', staffLenses)
  return { errors }
}

/** The page is there and has its figures: no bones, no movement. On a slow
 * machine the way from the landing address to a role's page can be seen. */
export async function settled(page) {
  await page.locator('.pn').waitFor({ timeout: 8000 })
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => document.querySelector('.pn-view') && !document.querySelector('.pn-bones'))
}
