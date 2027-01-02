// The addresses of the Drive test app (UEP-83): which page and view a
// `/health-check?…` or `/drive-test?…` names, and where every older address
// lands. Links live on in mails, notifications and bookmarks, so a key is never
// dropped here, only pointed at its new place.

/** @typedef {'hc' | 'dt'} AppPath */
/**
 * @typedef {object} Address
 * @property {string} tab      The page.
 * @property {string} view     The page's view; '' when it has only one.
 * @property {boolean} late    Open with only the late rows.
 * @property {string} find     What the find field starts with.
 * @property {number | null} batch
 */

export const PATHS = Object.freeze({ hc: '/health-check', dt: '/drive-test' })

/** Every page with its views, the first of them the default. */
const TABS = {
  hc: { assign: ['', 'paste', 'history'], checks: ['decide', 'yours', 'teams', 'moved', 'done', 'fixed'] },
  dt: { assign: ['', 'paste', 'history'], tests: ['review', 'history'], repeat: [''], history: ['sites', 'mine'] },
}
const DEFAULT_TAB = 'assign'

/** Work that is with contractors: the batches of the assignment page. */
const GIVEN = { tab: 'assign', view: 'history' }
/** Older tabs: the page and view they are now. */
const OLD_TABS = {
  hc: {
    pool: { tab: 'assign' }, basket: { tab: 'assign' },
    running: GIVEN,
    review: { tab: 'checks', view: 'decide' }, results: { tab: 'checks', view: 'decide' },
    remediation: { tab: 'checks', view: 'teams' }, reroutes: { tab: 'checks', view: 'yours' },
    history: { path: 'dt', tab: 'history', view: 'checks' },
    'dt-assign': { path: 'dt', tab: 'assign' }, 'dt-review': { path: 'dt', tab: 'tests', view: 'review' },
  },
  dt: {
    assignment: { tab: 'assign' },
    'in-progress': GIVEN, 'sent-back': GIVEN,
    review: { tab: 'tests', view: 'review' },
    done: { tab: 'history', view: 'tests' },
  },
}

/** Older `?filter=` of the checks, and older `?view=` of the tests and History. */
const OLD_FILTERS = { to_decide: { view: 'decide' }, open: GIVEN, overdue: { ...GIVEN, late: true }, completed: { view: 'done' } }
const PAST_TESTS = { tab: 'tests', view: 'history' }
const OLD_VIEWS = {
  assign: { move: GIVEN },
  checks: { open: GIVEN },
  tests: { with: GIVEN, reviewed: { view: 'history' }, done: { view: 'history' } },
  history: { tests: PAST_TESTS, reviewed: PAST_TESTS, done: PAST_TESTS, checks: { path: 'hc', tab: 'checks', view: 'done' }, recent: { view: 'mine' } },
}

/** @returns {Address & { path: AppPath }} */
function readAddress(path, params) {
  const asked = params.get('tab') || DEFAULT_TAB
  const place = { path, tab: asked, view: params.get('view') ?? '', ...OLD_TABS[path][asked] }
  Object.assign(place, OLD_VIEWS[place.tab]?.[place.view])
  const filter = place.tab === 'checks' ? OLD_FILTERS[params.get('filter')] : undefined
  if (filter) Object.assign(place, filter)
  const tab = place.tab in TABS[place.path] ? place.tab : DEFAULT_TAB
  const views = TABS[place.path][tab]
  return {
    path: place.path,
    tab,
    view: views.includes(place.view) ? place.view : views[0],
    late: params.get('late') === '1' || params.get('status') === 'late' || Boolean(filter?.late),
    find: params.get('q') ?? '',
    batch: Number(params.get('batch') ?? params.get('assignment')) || null,
  }
}

/** @param {{ path: AppPath, tab: string, view?: string, late?: boolean, find?: string, batch?: number | null }} place */
export function addressOf({ path, tab, view = '', late = false, find = '', batch = null }) {
  const params = new URLSearchParams({ tab })
  if (view && view !== TABS[path][tab][0]) params.set('view', view)
  if (batch) params.set('batch', batch)
  if (late) params.set('late', '1')
  if (find) params.set('q', find)
  return `${PATHS[path]}?${params}`
}

/**
 * What an address shows, or where it moved to.
 *
 * @param {AppPath} path
 * @param {URLSearchParams} params
 * @returns {{ address: Address & { path: AppPath }, redirect: string | null }}
 */
export function resolveAddress(path, params) {
  const address = readAddress(path, params)
  const isOld = address.path !== path || address.tab !== (params.get('tab') || DEFAULT_TAB) || params.has('filter')
    || params.has('status') || params.has('assignment') || (params.has('view') && params.get('view') !== address.view)
  return { address, redirect: isOld ? addressOf(address) : null }
}
