// Insights > Status (UEP-76): payloads at production size, shaped as
// GET /kpi/status, /holders, /national, /panel and /panel/villages answer:
// 31 provinces, more than ten reasons, one province with too few villages to
// compare. The totals of every payload agree with each other.

/** Key (the name in the data), name on screen, CRA region, coordinator, RM. */
const PROVINCES = [
  ['سیستان و بلوچستان', 'Sistan & Baluchestan', 'South East', 'Farid', 'Bastegani'], ['کرمان', 'Kerman', 'South East', 'Farid', 'Bastegani'],
  ['هرمزگان', 'Hormozgan', 'South East', 'Farid', 'Bastegani'], ['خراسان رضوی', 'Razavi Khorasan', 'North East', 'Zohreh', 'Bahramizadeh'],
  ['خراسان جنوبی', 'South Khorasan', 'North East', 'Zohreh', 'Bahramizadeh'], ['خراسان شمالی', 'North Khorasan', 'North East', 'Zohreh', 'Bahramizadeh'],
  ['گلستان', 'Golestan', 'North East', 'Zohreh', 'Nobakht'], ['فارس', 'Fars', 'South', 'Zohreh', 'Torabi'],
  ['کهگیلویه و بویراحمد', 'Kohgiluyeh & Boyer-Ahmad', 'South', 'Zohreh', 'Torabi'], ['بوشهر', 'Bushehr', 'South', 'Zohreh', 'Torabi'],
  ['خوزستان', 'Khuzestan', 'South West', 'Zohreh', 'Loveimi'], ['لرستان', 'Lorestan', 'South West', 'Zohreh', 'Rouhi'],
  ['ایلام', 'Ilam', 'South West', 'Zohreh', 'Rouhi'], ['کرمانشاه', 'Kermanshah', 'West', 'Hossein', 'Rouhi'],
  ['کردستان', 'Kurdistan', 'West', 'Hossein', 'Rouhi'], ['همدان', 'Hamadan', 'West', 'Hossein', 'Rouhi'],
  ['آذربایجان شرقی', 'East Azerbaijan', 'Azar', 'Hossein', 'Pirayesh'], ['آذربایجان غربی', 'West Azerbaijan', 'Azar', 'Hossein', 'Pirayesh'],
  ['اردبیل', 'Ardabil', 'Azar', 'Hossein', 'Pirayesh'], ['اصفهان', 'Isfahan', 'Central', 'Hossein', 'Rojhan'],
  ['چهارمحال و بختیاری', 'Chaharmahal & Bakhtiari', 'Central', 'Hossein', 'Rojhan'], ['یزد', 'Yazd', 'Central', 'Hossein', 'Rojhan'],
  ['مرکزی', 'Markazi', 'Central', 'Hossein', 'Rouhi'], ['مازندران', 'Mazandaran', 'North', 'Amir', 'Nobakht'],
  ['سمنان', 'Semnan', 'North', 'Amir', 'Allahyar'], ['تهران', 'Tehran', 'North', 'Amir', 'Allahyar'], ['البرز', 'Alborz', 'North', 'Amir', 'Allahyar'],
  ['گیلان', 'Gilan', 'North West', 'Amir', 'Fazl Talab'], ['زنجان', 'Zanjan', 'North West', 'Amir', 'Pirayesh'],
  ['قزوین', 'Qazvin', 'North West', 'Amir', 'Rouhi'], ['قم', 'Qom', 'Central', 'Hossein', 'Allahyar'],
]
const CONTRACTORS = ['Kavir Towers', 'Zagros Netco', 'Pishro Fan', 'Arvand Tel']
const OWN = 'Kavir Towers'
const OWN_PROVINCES = PROVINCES.slice(0, 8)
const GROUPINGS = { province: 'Province', region: 'CRA region', contractor: 'Contractor', coordinator: 'Coordinator', rm: 'Regional manager' }
const AT = { province: 1, region: 2, coordinator: 3, rm: 4 }
const AS_OF = '2026-12-22'

/** Reason, state, sites (or villages) it holds back, how many of them have no start date. */
const REASONS = {
  dt: [['Not started', 'ns', 412], ['With contractor', 'og', 386], ['Ready for drive test', 'og', 301], ['Health check', 'og', 248],
    ['Power', 'pr', 196], ['Transmission', 'pr', 141], ['Pending site development', 'pr', 118], ['Ongoing (from CPM)', 'og', 96, 21],
    ['Waiting for re-check', 'og', 62], ['Handed back', 'og', 47], ['Permit', 'pr', 31], ['Waiting for review', 'og', 24], ['Access road', 'pr', 12]],
  ict: [['Sent, waiting for ICT', 'og', 420], ['Not sent to ICT yet', 'ns', 310], ['Coverage', 'pr', 164], ['Waiting for feedback', 'og', 96], ['Quality', 'pr', 51], ['In validation', 'og', 33]],
  cra: [['Waiting for CRA', 'og', 610, 48], ['Not sent to CRA yet', 'ns', 502], ['Coverage', 'pr', 231], ['Throughput', 'pr', 88], ['Contractor fix', 'pr', 40]],
}
const BANDS = [['lt_1m', 0.4], ['m1_3', 0.3], ['m3_6', 0.2]]
const sum = (list) => list.reduce((a, b) => a + b, 0)
/** `n` split by `weights`, always adding up to it. */
function split(n, weights) {
  const all = sum(weights)
  const parts = weights.map((w) => Math.floor((n * w) / all))
  parts[0] += n - sum(parts)
  return parts
}
function agesOf(n, noDate) {
  const dated = n - noDate
  const ages = Object.fromEntries(BANDS.map(([key, share]) => [key, Math.round(dated * share)]))
  return { ...ages, gt_6m: dated - sum(Object.values(ages)), no_date: noDate }
}
const GROUP_OF = { og: 'In progress', pr: 'Problematic', ns: 'Not started' }

function column(stop, reasons) {
  const rows = reasons.map(([label, state, n, noDate = 0]) => ({
    group: GROUP_OF[state], tone: state === 'pr' ? 'bad' : 'progress', reason: label, label, state, owner: 'Contractor', owner_role: 'Contractor',
    villages: stop === 'dt' ? Math.round(n * 1.9) : n, sites: stop === 'dt' ? n : Math.ceil(n / 1.9), note: null, ages: agesOf(n, noDate),
  }))
  return { pending: { villages: sum(rows.map((r) => r.villages)), sites: sum(rows.map((r) => r.sites)) }, rows, owners: [], groups: [], only: stop === 'dt' ? null : Math.round(0.3 * sum(rows.map((r) => r.villages))) }
}
const left = (reasons) => sum(reasons.map(([, , n]) => n))

/** The chain, with drive test done and the approvals as what is not left. */
function chainOf(reasons, own) {
  const onAir = own ? 1200 : 5210
  const size = { sites: own ? 1200 : 6040, villages: own ? 2280 : 11476 }
  const doneSites = onAir - left(reasons.dt)
  const done = Math.round(doneSites * 1.9)
  const ict = done - left(reasons.ict)
  const cra = done - left(reasons.cra)
  const both = cra - Math.round((done - ict) / 3)
  const step = (key, villages, sites, tile) => ({ key, label: key, villages, sites, tile, tile_pct: tile && Math.round((tile.count * 1000) / tile.of) / 10 })
  const approved = (key, n) => step(key, n, Math.floor(n / 2), { unit: 'villages', count: n, of: done })
  return [
    step('assigned', size.villages, size.sites, null),
    ...(own ? [] : [step('on_air', Math.round(onAir * 1.9), onAir, { unit: 'sites', count: onAir, of: size.sites })]),
    step('dt_done', done, doneSites, { unit: 'sites', count: doneSites, of: onAir }),
    approved('ict_approved', ict), approved('cra_approved', cra), approved('both_approved', both),
  ]
}

const ownReasons = () => ({
  dt: [...OWN_PROVINCES.map(([, name], i) => [name, 'og', 74 - i * 8]), ['Handed in', 'ns', 38]],
  ict: REASONS.ict.map(([label, state, n]) => [label, state, Math.round(n / 4)]),
  cra: REASONS.cra.map(([label, state, n]) => [label, state, Math.round(n / 4)]),
})
const isOwn = (view) => view === 'contractor'
const reasonsFor = (view) => (isOwn(view) ? ownReasons() : REASONS)
const groupingList = (keys) => keys.map((key) => ({ key, label: GROUPINGS[key] }))

export function status(_url, view) {
  const reasons = reasonsFor(view)
  return {
    as_of: AS_OF, own: isOwn(view),
    scope: isOwn(view) ? { lens: 'contractor', key: OWN, label: OWN } : { lens: 'country', key: 'Whole country', label: 'Whole country' },
    groupings: groupingList(isOwn(view) ? ['province'] : Object.keys(GROUPINGS)),
    chain: chainOf(reasons, isOwn(view)),
    columns: Object.fromEntries(Object.entries(reasons).map(([stop, list]) => [stop, column(stop, list)])),
  }
}

/** The members of a grouping: [key, label, province row]. */
function membersOf(groupBy, view) {
  if (groupBy === 'contractor') return CONTRACTORS.map((name) => [name, name])
  const rows = isOwn(view) ? OWN_PROVINCES : PROVINCES
  if (groupBy === 'province') return rows.map((row) => [row[0], row[1], row])
  return [...new Set(rows.map((row) => row[AT[groupBy]]))].map((name) => [name, name])
}

export function holders(url, view) {
  const query = new URL(url).searchParams
  const expand = query.get('expand')
  const groupBy = query.get('group_by')
  const members = membersOf(expand ? 'contractor' : groupBy, view)
  const reasons = reasonsFor(view)
  const scale = expand ? 0.05 : 1
  const weights = members.map((_, i) => 4 + ((i * 7) % 11))
  const states = {}
  for (const [stop, list] of Object.entries(reasons)) {
    states[stop] = Object.fromEntries(['og', 'pr', 'ns'].map((state) => [state, split(Math.round(left(list.filter((r) => r[1] === state)) * scale), weights)]))
  }
  const rowOf = (key, label, pick, meta = null) => {
    const own = Object.fromEntries(Object.entries(states).map(([stop, by]) => [stop, Object.fromEntries(Object.entries(by).map(([state, parts]) => [state, pick(parts)]))]))
    return { key, label, meta, states: own, ...Object.fromEntries(Object.entries(own).map(([stop, by]) => [stop, sum(Object.values(by))])) }
  }
  return {
    as_of: AS_OF, group_by: groupBy, expand,
    rows: members.map(([key, label, row], i) => rowOf(key, label, (parts) => parts[i], row && !isOwn(view) ? { coordinator: row[3], rm: row[4] } : null)),
    totals: rowOf('total', 'Total', sum),
  }
}

const MEASURES = { onair: 'on_air', dt: 'dt_done', ict: 'ict_approved', cra: 'cra_approved', full: 'both_approved' }
export function national(url, view) {
  const groupBy = new URL(url).searchParams.get('group_by')
  const steps = Object.fromEntries(chainOf(reasonsFor(view), isOwn(view)).map((step) => [step.key, step]))
  const country = Object.fromEntries(Object.entries(MEASURES).filter(([, step]) => steps[step])
    .map(([measure, step]) => [measure, { ...steps[step].tile, pct: steps[step].tile_pct }]))
  const members = membersOf(groupBy, view)
  const measuresOf = (i) => Object.fromEntries(Object.entries(country).map(([measure, { unit, pct }]) => {
    const of = i === members.length - 1 && members.length > 9 ? 6 : 90 + ((i * 53) % 240)
    const count = Math.max(0, Math.min(of, Math.round((of * (pct + ((i * 17) % 41) - 20)) / 100)))
    return [measure, { unit, count, of, pct: Math.round((count * 1000) / of) / 10 }]
  }))
  return {
    as_of: AS_OF, group_by: groupBy, national: isOwn(view) ? null : country, low_sample_threshold: 10,
    rows: members.map(([key, label], i) => ({ key, label, named: true, measures: measuresOf(i) })),
  }
}

const STOPS = ['dt', 'ict', 'cra']
/** One selection; every step taken in it leaves a fifth. */
/** What only the Map asks for (UEP-77). */
const MAP_PENDING = { on_air_pending: 420, both_pending: 960 }

export function panel(url, view) {
  const filters = new URL(url).searchParams.getAll('f').map((text) => ({ key: text.slice(0, text.indexOf(':')), value: text.slice(text.indexOf(':') + 1) }))
  const stage = filters.find((f) => f.key === 'col').value
  const stop = STOPS.includes(stage)
  const reasons = filters.filter((f) => f.key === 'reason').map((f) => f.value)
  const steps = filters.filter((f) => !['col', 'reason', 'onair'].includes(f.key)).length
  const list = stop ? reasonsFor(view)[stage].filter(([label]) => !reasons.length || reasons.includes(label)) : []
  const all = stop ? left(list) : (chainOf(reasonsFor(view), isOwn(view)).find((step) => step.key === stage)?.villages ?? MAP_PENDING[stage])
  const inSites = ['dt', 'on_air_pending'].includes(stage)
  const n = Math.max(1, Math.round(all / 5 ** steps))
  const rowsOf = (names) => split(n, names.map((_, i) => names.length - i + 2)).map((count, i) => ({ key: names[i][0], label: names[i][1], count }))
  const fixed = new Set(filters.map((f) => f.key))
  const people = isOwn(view) ? [] : ['contractor', 'coordinator', 'rm', 'region']
  const ages = [['lt_1m', 'Under 1 month'], ['m1_3', '1 to 3 months'], ['m3_6', '3 to 6 months'], ['gt_6m', 'Over 6 months']]
  const titles = { contractor: 'By contractor', coordinator: 'By coordinator', rm: 'By regional manager', region: 'By CRA region' }
  const section = (key, title, names) => ({ key, title, rows: rowsOf(names) })
  return {
    as_of: AS_OF, unit: inSites ? 'sites' : 'villages', filters: filters.map((f) => ({ ...f, label: f.value })),
    sites: inSites ? n : Math.ceil(n / 1.9), villages: inSites ? Math.round(n * 1.9) : n,
    sections: [
      ...(list.length > 1 && !(isOwn(view) && stage === 'dt') ? [section('reason', 'By reason', list.map(([label]) => [label, label]))] : []),
      ...(stop && !fixed.has('age') ? [section('age', 'Waiting time', ages)] : []),
      ...people.filter((key) => !fixed.has(key)).map((key) => section(key, titles[key], membersOf(key, view))),
      ...(fixed.has('province') ? [] : [section('province', 'By province', membersOf('province', view))]),
    ],
  }
}

export function panelVillages(url, view) {
  const query = new URL(url).searchParams
  const { villages: total } = panel(url, view)
  const offset = Number(query.get('offset') ?? 0)
  const count = Math.max(0, Math.min(Number(query.get('limit') ?? 100), total - offset))
  const rows = Array.from({ length: count }, (_, k) => {
    const i = offset + k
    return {
      id: i + 1, village_id: i === 2 ? null : `${100100 + i}`, village_name: `روستای ${i + 1}`, site_id: `SB${1000 + Math.floor(i / 2)}`,
      province: PROVINCES[i % PROVINCES.length][1], dt_status: 'Ongoing', dt_reason: 'With contractor', ict_status: 'Drive test not done', ict_reason: null,
      cra_status: 'Drive test not done', cra_reason: null, dt_days: 63 - (i % 40), ict_days: null, cra_days: null,
    }
  })
  return { total, own: isOwn(view), rows }
}

/** Home's drill through the same endpoint family. */
export function rpStatusDrill(url) {
  const query = new URL(url).searchParams
  const unit = query.get('unit') ?? 'villages'
  const items = Array.from({ length: 60 }, (_, i) => ({
    site_id: `SB${1000 + Math.floor(i / 2)}`, village_id: `${100100 + i}`, village_name: `روستای ${i + 1}`,
    province: PROVINCES[i % PROVINCES.length][1], contractor: 'پیشرو فن', state: 'With contractor', days: 63 - (i % 40),
  }))
  const groups = query.get('group_by')
    ? [{ name: 'Sara Karimi', villages: 40, sites: 20 }, { name: 'Amir Nobakht', villages: 20, sites: 10 }]
    : undefined
  return { unit, total: 60, villages: 60, sites: 30, items, ...(groups ? { groups } : {}) }
}

export const staffLenses = {
  selectable: true,
  options: Object.fromEntries(Object.keys(GROUPINGS).map((key) => [key, membersOf(key).map(([value]) => value)])),
  past: { coordinator: ['Former Coordinator'], rm: [], region: [] },
  labels: { province: Object.fromEntries(PROVINCES.map(([key, name]) => [key, name])) },
}
export const coordinatorLenses = {
  selectable: false, lens: 'rm', key: 'Nobakht', options: { rm: ['Nobakht'] }, contractors: CONTRACTORS,
}
