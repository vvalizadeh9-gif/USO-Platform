// Insights (UEP-48): payloads for the Map's ranks, Month book and Admin › User activity, at production size
// (31 provinces, a dozen contractors, 21 months, 30 users) so "the page never
// scrolls, the lists do" is tested with more rows than fit.
import { gapsMap } from './fixtures.js'

const CONTRACTORS = ['RP-Alpha', 'Pishro Fan', 'Tavan Ertebat', 'Sepehr Net', 'Arya Tel', 'Navid Com', 'Mehr Link',
  'Pars Tower', 'Kaveh Net', 'Saba Tel', 'Rayan Com', 'Atlas Wave']
const COORDINATORS = ['A. Karimi', 'M. Rahimi', 'S. Ahmadi', 'R. Jafari', 'N. Moradi']
const RMS = ['H. Sadeghi', 'F. Nouri', 'Pirayesh', 'Nobakht']

/** The map with the server's UEP-48 additions: each shape's approval rate
 * and rank (lowest first), and the national rates. */
export function rankedMap() {
  const approval = (f) => (f.reached ? Math.round(((f.reached - f.stopped) * 1000) / f.reached) / 10 : null)
  const rank = (rows) => {
    for (const k of ['onair', 'dt', 'ict', 'cra', 'both']) {
      const compared = rows.filter((r) => r[k].reached && !r[k].low_sample).sort((a, b) => approval(a[k]) - approval(b[k]))
      rows.forEach((r) => {
        const at = compared.indexOf(r)
        r[k] = { ...r[k], approval_rate: approval(r[k]), rank: at < 0 ? null : at + 1, of: compared.length }
      })
    }
    return rows
  }
  // Every step from the same site and village counts the steps card shows, so
  // the layers, the card and the list agree as the server's do.
  const step = (done, base, unit) => {
    const [passed, reached] = [done[unit], base[unit]]
    return { stopped: reached - passed, reached, rate: null, low_sample: reached < gapsMap.low_sample_threshold,
      sites: { approved: done.sites, reached: base.sites } }
  }
  const extra = (r) => {
    const { delivery: d, ict, cra } = r.detail
    const both = { approved: { sites: Math.round(cra.approved.sites * 0.8), villages: Math.round(cra.approved.villages * 0.8) } }
    return {
      ...r, detail: { ...r.detail, both },
      onair: step(d.on_air, d.assigned, 'sites'), dt: step(d.dt, d.on_air, 'sites'),
      ict: step(ict.approved, d.dt, 'villages'), cra: step(cra.approved, d.dt, 'villages'), both: step(both.approved, d.dt, 'villages'),
    }
  }
  const copy = (rows) => rows.map(extra)
  const total = extra(gapsMap.total)
  return {
    ...gapsMap,
    total,
    national: Object.fromEntries(['onair', 'dt', 'ict', 'cra', 'both'].map((k) => [k, approval(total[k])])),
    provinces: rank(copy(gapsMap.provinces)),
    regions: rank(copy(gapsMap.regions)),
  }
}

const USERS = [['Vahid', 'PM'], ['GM office', 'Viewer'], ...COORDINATORS.map((n) => [n, 'Coordinator']),
  ...RMS.map((n) => [n, 'RegionalManager']), ...CONTRACTORS.map((n) => [n, 'Contractor']), ['NWG R&D desk', 'NwgPlanning'],
  ['CPG Power desk', 'CpgPower'], ['MS desk', 'ManagedService'], ['Huawei desk', 'HuaweiCleanup'], ['Admin', 'Admin']]

export function activitySummary(url) {
  const q = new URL(url).searchParams
  const n = { today: 1, 7: 7, 30: 30 }[q.get('range') ?? '7'] ?? 14
  const days = Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 11 - (n - 1 - i)))
    return { date: d.toISOString().slice(0, 10), shamsi: `${((20 - (n - 1 - i)) % 30 + 30) % 30 || 30} Azar`, label_fa: '', friday: d.getUTCDay() === 5 }
  })
  const rows = USERS.map(([name, role], u) => {
    const quiet = [4, 11, 16, 19].includes(u)
    const cells = days.map((d, i) => (quiet || d.friday ? 0 : (u * 7 + i * 13) % 41))
    return { user_id: u + 1, name, role, cells, total: cells.reduce((a, b) => a + b, 0), signins: quiet ? 0 : n, last_signin_days: quiet ? 9 + u : 0 }
  })
  const quiet = rows.filter((r) => r.last_signin_days >= 7)
  const actions = rows.reduce((a, r) => a + r.total, 0)
  return {
    from: days[0].date, to: days.at(-1).date, days, rows,
    tiles: { active_users: rows.length - quiet.length, accounts: rows.length, actions, actions_per_day: Math.round((actions / n) * 10) / 10,
      signins: rows.reduce((a, r) => a + r.signins, 0), quiet_users: quiet.length },
    quiet: quiet.map(({ user_id, name, role, last_signin_days }) => ({ user_id, name, role, last_signin_days })),
    roles: [...new Set(USERS.map(([, r]) => r))].sort(), max_cell: 40,
  }
}

export function activityFeed() {
  const verbs = ['Validated an ICT letter', 'Confirmed a drive test', 'Filed a CRA letter', 'Exported a village list', 'Commented on an acceptance case']
  return {
    user_id: 3, name: 'A. Karimi', day: { date: '2026-12-11', shamsi: '20 Azar', label_fa: '', friday: false }, truncated: false,
    items: Array.from({ length: 18 }, (_, i) => ({ id: i + 1, time: `${String(17 - Math.floor(i / 2)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`,
      action: verbs[i % verbs.length], kind: i % 5 === 3 ? 'export' : 'change', record: i % 2 ? `SB${1200 + i}` : `V-${120400 + i}` })),
  }
}
