// The Admin pages' API (UEP-84) with a small memory: what one request saves,
// the next one reads. Only what the pages do is here; the rules themselves are
// tested against the real API in backend/tests.
import { readFileSync } from 'node:fs'
import { signIn } from './mockApi.js'
import * as F from './fixtures.js'
import { changes, comparisons, sites } from './cpmComparisons.js'
import { adminContractors, reasonsAdmin, rejectionCategoriesAdmin } from './workFixtures.js'

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const MATRIX = read('../src/lib/accessMatrix.json')
const IRAN = read('../src/pages/insights/map/iranMap.json').provinces

export const ADMIN = { id: 1, username: 'admin', full_name: 'Mina Rahimi', role: { name: 'Admin' }, must_change_password: false }
export const VIEWER = { ...F.PM, id: 6, username: 'viewer', role: { name: 'Viewer' } }

const DAY = 86400000
const ago = (days) => new Date(Date.now() - days * DAY).toISOString()
const OWNERS = ['CpgPower', 'CpgRolloutPM', 'ManagedService', 'NwgPlanning', 'HuaweiCleanup']

const cpmImport = (id, days, filename) => ({ id, filename, created_at: ago(days), imported_by_name: 'Mina Rahimi', size_bytes: 4194304, new_count: 2, new_villages_count: 3, changed_count: 0 })
const CPM_CHECK = { new_count: 2, new_villages_count: 3, unchanged_count: 4350, skipped_satellite: 0, header_warnings: [], changes: [], sites: [] }

const PROVINCES = Object.entries(IRAN).map(([name, p], i) => ({ id: i + 1, name, en: p.en }))
const ROLES = Object.entries(MATRIX.data_scope).map(([name, scope], i) => ({
  id: i + 1, name, data_scope_type: scope, is_category_owner: OWNERS.includes(name), description: '', landing: 'standard', is_system: true,
}))
const roleOf = (name) => ROLES.find((r) => r.name === name)

/** The catalogue and what each role has, from the same file the backend's tests read. */
const FEATURES = [
  ...Object.entries(MATRIX.areas).map(([key]) => ({ key, levels: ['view'] })),
  ...Object.entries(MATRIX.features).map(([key, f]) => ({ key, levels: f.edit.length ? ['view', 'edit'] : ['view'] })),
].map((f, i) => ({ ...f, app: 'Admin', label: f.key, description: '', sort_order: i }))
const grantsOf = (role) => {
  const areas = Object.entries(MATRIX.areas).filter(([, a]) => [...a.offered, ...a.direct].includes(role)).map(([key]) => [key, 'view'])
  const features = Object.entries(MATRIX.features).map(([key, f]) => [key, f.edit.includes(role) ? 'edit' : f.view.includes(role) && 'view'])
  return Object.fromEntries([...areas, ...features.filter(([, level]) => level)])
}

const person = (id, first, last, role, more = {}) => ({
  id, first_name: first, family_name: last, full_name: `${first} ${last}`, username: `${first[0]}.${last}`.toLowerCase(), email: null, phone: null,
  role: roleOf(role), contractor_id: null, sees_all_provinces: MATRIX.data_scope[role] === 'all', provinces: [], status: 'Active', active: true,
  must_change_password: false, last_login_at: ago(1), ...more,
})
const keeps = (from, to) => ({ provinces: PROVINCES.slice(from, to).map(({ id, name }) => ({ id, name })) })

const SLA = [
  ['hc_assign', 'health_check', 14], ['hc_check', 'health_check', 3], ['hc_decide', 'health_check', 1], ['remediation:1', 'remediation', 7], ['remediation:2', 'remediation', 8],
  ['dt_assign', 'drive_test', 14], ['dt_test', 'drive_test', 14], ['dt_review', 'drive_test', 1], ['submit_cycle', 'drive_test', 14], ['mojri_follow_up', 'drive_test', 30],
  ['pip_share', 'monthly_plan', 5], ['pip_answer', 'monthly_plan', 2], ['pip_approve', 'monthly_plan', 2],
  ['ict_file', 'acceptance', 14], ['ict_reply', 'acceptance', 30], ['cra_file', 'acceptance', 14], ['cra_reply', 'acceptance', 30], ['validate', 'acceptance', 2], ['refile', 'acceptance', 7],
]

const health = () => ({
  db_status: 'ok', alembic_mismatch: false, pending_change_requests_count: 0, summary: { status: 'normal', headline: 'All systems normal', problems: [] },
  kubernetes_connected: false, kubernetes_message: 'Not connected', app: null, resources: null,
  database: { bytes: 3.2e9, files_bytes: 4e8, growth_90d_bytes: 4e8, largest_tables: [{ table: 'stored_files', bytes: 4e8 }, { table: 'audit_logs', bytes: 3e8 }],
    series: Array.from({ length: 90 }, (_, i) => ({ day: ago(89 - i).slice(0, 10), db_bytes: 2.8e9 + i * 5e6, files_bytes: 0 })) },
  backups: { confirmed_on: ago(1).slice(0, 10), note: null, entered_by: 'Mina Rahimi', entered_at: ago(1), state: 'ok', age_days: 1 },
  freshness: { cpm: { at: ago(3), by: 'Mina Rahimi', rows: 3083, filename: 'cpm.xlsx' }, mojri: null, mojri_state: 'unknown', migrations: { current: 'a', head: 'a', mismatch: false, state: 'ok' } },
  usage: { active_today: 37, failed_logins_24h: 2, errors_24h: 0, series_14d: Array.from({ length: 14 }, (_, i) => ({ day: ago(13 - i).slice(0, 10), active_users: 20 + (i % 5) * 3 })) },
})

/** The copy of a week, `n` weeks ago. */
const copyOf = (n, more) => ({ filename: `uep-week-${n}.uepcopy`, status: 'ready', nightly: true, made_by: null, size_bytes: 5.84e9 - n * 3.1e7, documents: 412 - n * 2, missing: 0, made_at: n ? new Date(new Date().setHours(2, 4, 0, 0) - n * 7 * DAY).toISOString() : new Date(new Date().setHours(2, 4, 0, 0)).toISOString(), expires_at: ago(7 * n - 14), ...more })

export class AdminServer {
  constructor() {
    this.people = [
      person(1, 'Mina', 'Rahimi', 'Admin'), person(2, 'Zohreh', 'Ahmadi', 'Coordinator', keeps(0, 12)), person(3, 'Hossein', 'Karimi', 'Coordinator', keeps(12, 31)),
      person(4, 'Omid', 'Sadeghi', 'PM'), person(5, 'Reza', 'Moradi', 'Contractor', { contractor_id: 1 }), person(6, 'Sara', 'Jafari', 'Viewer', { last_login_at: null }),
    ]
    this.roles = ROLES.map((r) => ({ ...r, grants: grantsOf(r.name), hidden_in_menus: [] }))
    this.own = {}
    this.firms = structuredClone(adminContractors)
    this.sla = SLA.map(([step_key, area, days]) => ({ step_key, area, days, label: step_key, meta: 'PM · from → to' }))
    this.categories = [[1, 'Temp Power', 'CpgPower'], [2, 'CPG Project', 'CpgRolloutPM']]
      .map(([id, name, owner]) => ({ id, name, active: true, owner_role_id: roleOf(owner).id, owner_role_name: owner, sla_days: 7, open_fixes: 3, total_fixes: 12 }))
    this.moves = []
    this.batch = { id: 5, number: 5, filename: 'filled.xlsx', status: 'previewed', uploaded_by: 'Programme', uploaded_at: ago(0), applied_at: null, answer: null }
    this.kind = 'work'
    this.cpm = [cpmImport(6, 31, 'CPM 1405-09.xlsx')]
    // What the CPM files changed: none, until a test compares them (compareCpm).
    this.comparisons = []
    this.sites = []
    this.sent = []
    this.backups = [0, 1].map((n) => copyOf(n, { id: 3 - n, downloaded_at: n ? ago(7 * n) : null }))
    this.copyPassword = { set_by: 'Mina Rahimi', set_at: ago(9) }
    this.putBack = null
  }

  assigning() {
    const coordinators = this.people.filter((p) => p.role.name === 'Coordinator').map((p) => ({ id: p.id, full_name: p.full_name, provinces: p.provinces.map((q) => q.name) }))
    return { owner_id: this.ownerId ?? null, coordinators }
  }

  keeperOf(id) { return this.people.find((p) => p.role.name === 'Coordinator' && p.provinces.some((q) => q.id === id)) }

  provinceMap(changeId) {
    const row = ({ id, name, en }) => { const by = this.keeperOf(id); return { id, fa: name, en, coordinator_user_id: by?.id ?? null, coordinator_name: by?.full_name ?? null } }
    const team = this.people.filter((p) => p.role.name === 'Coordinator')
      .map((p, i) => ({ user_id: p.id, name: p.full_name, initials: '', colour_index: i, linked: true, regions: 1, provinces: p.provinces.length }))
    return { regions: [{ name: 'Iran', provinces: PROVINCES.map(row) }], coordinators: team, total_provinces: 31, last_change: null, change_id: changeId }
  }

  /** Gives a province and returns who had it. */
  give(id, to) {
    const from = this.keeperOf(id)
    const { name } = PROVINCES.find((p) => p.id === id)
    for (const p of this.people) if (p.role.name === 'Coordinator') p.provinces = p.provinces.filter((q) => q.id !== id)
    this.people.find((p) => p.id === to)?.provinces.push({ id, name })
    return from
  }

  /** Two CPM files came in, and the second one asks something. */
  compareCpm() {
    this.cpm = [cpmImport(2, 1, 'CPM 1405-10.xlsx'), cpmImport(1, 31, 'CPM 1405-09.xlsx')]
    Object.assign(this, { comparisons, sites: structuredClone(sites) })
    return this
  }

  move(pairs) {
    const change = { change_id: `c${this.moves.length + 1}`, by: 'Mina Rahimi', at: ago(0), changes: [], back: [] }
    for (const [id, to] of pairs) {
      const from = this.give(id, to)
      change.back.push([id, from?.id])
      change.changes.push({ cra_region: 'Iran', provinces: 1, names: [PROVINCES.find((p) => p.id === id).en], old: from?.full_name ?? null, new: this.people.find((p) => p.id === to)?.full_name })
    }
    this.moves.unshift(change)
    return change.change_id
  }

  accessOf(id) {
    const { role, ...user } = this.people.find((p) => p.id === id)
    const { grants } = this.roles.find((r) => r.id === role.id)
    const own = this.own[id] ?? {}
    return {
      user: { id, username: user.username, full_name: user.full_name, role: role.name, role_id: role.id, status: user.status },
      features: FEATURES.map(({ key }) => ({ key, role_level: grants[key] ?? 'none', effective: own[key] ?? grants[key] ?? 'none', exception: null })),
    }
  }

  fields({ role_id: roleId, province_ids: ids, password: _password, ...rest }) {
    return {
      ...rest,
      ...(rest.first_name && { full_name: `${rest.first_name} ${rest.family_name}` }),
      ...(roleId && { role: ROLES.find((r) => r.id === roleId) }),
      ...(ids && { provinces: PROVINCES.filter((p) => ids.includes(p.id)).map(({ id, name }) => ({ id, name })) }),
    }
  }

  file() {
    const { answer, ...batch } = this.batch
    const none = { new: 0, same: 0, conflicts: 0, errors: 0 }
    return {
      ...batch, result: { kept_rows: 0 },
      counts: { dt: { ...none, new: 1, conflicts: 1 }, ict: { ...none, new: 2, errors: 1 }, cra: none, rows: 4, row_errors: 1, warnings: [], already_imported_as: null, records: 9, sites: 2, villages: 2 },
      decisions: { new: 3, conflicts: 1, undecided: answer ? 0 : 1, use_file: Number(answer === 'file'), to_apply: answer === 'file' ? 4 : 3 },
    }
  }

  answer(method, path, params, body) {
    const id = Number(path.match(/\/(\d+)(\/|$)/)?.[1])
    const at = `${method} ${path.replace(/\/\d+(?=\/|$)/, '/:id')}`
    if (method !== 'GET') this.sent.push([at, body])
    const one = this.people.find((p) => p.id === id)
    switch (at) {
      case 'GET /reference/roles': return ROLES
      case 'GET /reference/provinces': return PROVINCES.map(({ id: key, name }) => ({ id: key, name }))
      case 'GET /admin/today': return { password_requests: 0, unknown_names: [{ username: 'm.rahimy', tries: 2, last_at: ago(1) }], quiet_accounts: [], cpm_changes: 0, backup: { age_days: 1, waiting: false }, copy: null }
      case 'GET /assignment-owner': return this.assigning()
      case 'PUT /assignment-owner': this.ownerId = body.user_id; return this.assigning()
      case 'GET /admin/users': return this.people
      case 'POST /admin/users': {
        const made = { ...person(this.people.length + 1, 'New', 'Person', 'Viewer', { last_login_at: null }), ...this.fields(body) }
        this.people.push(made)
        return made
      }
      case 'PATCH /admin/users/:id': return Object.assign(one, this.fields(body))
      case 'POST /admin/users/:id/status': return Object.assign(one, { status: body.status })
      case 'GET /admin/access/features': return FEATURES
      case 'GET /admin/access/roles': return this.roles.map((r) => ({ ...r, user_count: this.people.filter((p) => p.role.id === r.id).length }))
      case 'PUT /admin/access/roles/:id': {
        const role = this.roles.find((r) => r.id === id)
        role.grants = Object.fromEntries(Object.entries({ ...role.grants, ...body.grants }).filter(([, level]) => level !== 'none'))
        return role
      }
      case 'GET /admin/access/users/:id': return this.accessOf(id)
      case 'PUT /admin/access/users/:id/overrides': this.own[id] = { ...this.own[id], ...body.levels }; return this.accessOf(id)
      case 'GET /admin/access/history': return { total_count: 0, items: [] }
      case 'GET /admin/province-assignments': return this.provinceMap()
      case 'GET /admin/province-assignments/history': return this.moves
      case 'PUT /admin/province-assignments': return this.provinceMap(this.move(body.changes.map((c) => [c.province_id, c.coordinator_user_id])))
      case 'GET /admin/contractors': return this.firms
      case 'PATCH /admin/contractors/:id': { const firm = this.firms.find((f) => f.id === id); firm.jobs = { ...firm.jobs, ...body.jobs }; return firm }
      case 'GET /admin/sla-policies': return { areas: [], rows: this.sla, last_change: { by: 'Mina Rahimi', at: ago(2) } }
      case 'PUT /admin/sla-policies': for (const c of body.changes) this.sla.find((s) => s.step_key === c.step_key).days = c.days; return { rows: this.sla }
      case 'GET /admin/problem-categories': return this.categories
      case 'GET /admin/rejection-categories': return rejectionCategoriesAdmin
      case 'GET /admin/reasons/dt-send-back': return reasonsAdmin['dt-send-back']
      case 'GET /admin/reasons/validation-return': return reasonsAdmin['validation-return']
      case 'GET /admin/system-health': return health()
      case 'GET /admin/backup-files': {
        // Made by the time the page has asked twice; put back in two more steps.
        for (const f of this.backups) if (f.status === 'making' && f.asked++ > 0) f.status = 'ready'
        const next = { checking: 'replacing', replacing: 'done' }[this.putBack?.status]
        if (next && this.putBack.asked++ > 1) Object.assign(this.putBack, { status: next, asked: 0 })
        return { available: true, keep_days: 14, every: 'Saturday after 02:00', files: this.backups, password: this.copyPassword, restore: this.putBack, restore_phrase: 'REPLACE EVERYTHING', restore_part_bytes: 8388608 }
      }
      case 'PUT /admin/backup-files/password': this.copyPassword = { set_by: 'Mina Rahimi', set_at: ago(0) }; return {}
      case 'POST /admin/backup-files': this.backups.unshift(copyOf(0, { id: 100 + this.backups.length, nightly: false, made_by: 'Mina Rahimi', status: 'making', asked: 0, downloaded_at: null })); return { id: this.backups[0].id }
      case 'POST /admin/backup-files/restore': this.putBack = { id: 1, filename: body.filename, size_bytes: body.size, status: 'receiving', message: null, copy_of: ago(1), asked: 0 }; return { id: 1 }
      case 'PUT /admin/backup-files/restore/:id/parts/0': return {}
      case 'POST /admin/backup-files/restore/:id/start': this.putBack.status = 'checking'; return { id: 1 }
      case 'DELETE /admin/backup-files/restore': this.putBack = null; return {}
      case 'DELETE /admin/backup-files/:id': this.backups = this.backups.filter((f) => f.id !== id); return {}
      case 'GET /admin/audit-logs': return { total_count: 1, items: [{ id: 1, user_full_name: 'Mina Rahimi', action: 'LOGIN_SUCCESS', entity_type: 'User', entity_id: 1, created_at: ago(0), result: 'Success' }] }
      case 'GET /admin/signin-settings': return { support_name: 'Service desk', support_phone: '1234', notice_enabled: false }
      case 'POST /admin/files/recognise': return this.kind === 'cpm' ? { kind: 'cpm', upload: 'held' } : { kind: 'work' }
      case 'POST /admin/cpm/preview': return CPM_CHECK
      case 'POST /admin/cpm/import': this.cpm.unshift(cpmImport(7, 0, 'CPM 1405-10.xlsx')); return this.cpm[0]
      case 'GET /admin/cpm/import-history': return this.cpm
      case 'GET /admin/cpm/comparisons': return this.comparisons
      case 'GET /admin/cpm/comparisons/provinces': return ['کرمان', 'یزد']
      case 'GET /admin/cpm/comparisons/:id/changes': return changes.filter(() => id === comparisons[0].id)
      case 'GET /admin/cpm/comparisons/:id/sites': return this.sites.filter(() => id === comparisons[0].id)
      case 'POST /admin/cpm/comparisons/answers':
        for (const a of body.answers) Object.assign(this.sites.find((s) => `${s.requests}` === `${a.requests}`), { answer: a.take ? 'taken' : 'refused', requests: [], can_retest: false })
        return {}
      case 'POST /admin/cpm/removed-sites/:id/restore': Object.assign(this.sites.find((s) => s.restore_id === id), { restore_id: null, short: 'Kept in UEP' }); return {}
      case 'GET /admin/cpm/changes': return [{ file: comparisons[0], changes: changes.filter((c) => c.site_code === params.get('site_code') && c.village_code === params.get('village_code')) }]
      case 'GET /data-import/batches': return this.batch.applied_at ? [this.file()] : []
      case 'POST /data-import/batches': return this.file()
      case 'GET /data-import/batches/:id/preview': return { tab: params.get('tab'), total: 1, page: 1, page_size: 50, items: params.get('tab') === 'errors'
        ? [{ row: 4, site_id: 'S7', messages: ['Drive test not done for this site'] }]
        : [{ id: 77, site_id: 'S5', site_type: 'New Site', village_code: null, field_label: 'DT contractor', uep_value: 'Contractor B', file_value: 'Contractor A', decision: this.batch.answer }] }
      case 'POST /data-import/batches/:id/decisions': this.batch.answer = body.decision; return { decisions: this.file().decisions }
      case 'POST /data-import/batches/:id/apply': Object.assign(this.batch, { status: 'applied', applied_at: ago(0) }); return this.file()
      case 'POST /data-import/batches/:id/undo': this.batch.status = 'undone'; return this.file()
      default: break
    }
    if (method === 'POST' && path.startsWith('/admin/province-assignments/revert/')) {
      return this.provinceMap(this.move(this.moves.find((m) => m.change_id === path.split('/').pop()).back))
    }
    return method === 'GET' ? [] : {}
  }
}

/** Signs `user` in and answers the Admin pages from `server`. */
export async function openAdmin(page, path, { user = ADMIN, server = new AdminServer() } = {}) {
  await signIn(page, user)
  await page.route(/\/api\/v1\/(admin|assignment-owner|data-import|reference\/(roles|provinces))/, (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname.includes('/admin/activity')) return route.fallback()
    const isJson = request.headers()['content-type']?.includes('json')
    const body = server.answer(request.method(), url.pathname.replace('/api/v1', ''), url.searchParams, isJson ? request.postDataJSON() : null)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto(path)
  return server
}
