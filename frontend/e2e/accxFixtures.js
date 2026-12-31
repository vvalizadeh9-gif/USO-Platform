// Example payloads for the UEP-46 Acceptance dashboard, shaped like
// GET /acceptance/dashboard, /acceptance/dashboard/drill and
// /acceptance/progress?year=1405. Numbers are made up; only the shape
// matters to the layout and unit tests.
const MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand']
const c = (villages) => ({ villages, sites: Math.round(villages / 2.2) })
const DT = [210, 236, 251, 262, 270, 281, 290, 296, 140]
const OK = { village: [160, 190, 214, 236, 248, 262, 275, 288, 118], ict: [190, 214, 240, 251, 262, 270, 282, 291, 131], cra: [175, 200, 222, 240, 252, 266, 279, 290, 124] }
const IP = [220, 230, 240, 250, 260, 270, 280, 290, 300, 300, 300, 300]
const CP = [200, 215, 230, 240, 250, 262, 270, 285, 290, 295, 300, 305]
const START = { dt: 9800, ok: { village: 9236, ict: 9096, cra: 9179 } }

function periods() {
  let cumDt = START.dt
  const cumOk = { ...START.ok }
  return MONTHS.map((name, i) => {
    const future = i > 8
    const dt = future ? 0 : DT[i]
    cumDt += dt
    const approved = {}
    const cumApproved = {}
    for (const k of Object.keys(OK)) {
      const n = future ? 0 : OK[k][i]
      cumOk[k] += n
      approved[k] = c(n)
      cumApproved[k] = c(cumOk[k])
    }
    return { year: 1405, month: i + 1, label: `${name} 1405`, future, is_open: i === 8, dt_done: c(dt), cum_dt_done: c(cumDt), approved, cum_approved: cumApproved }
  })
}

// What each authority rejected: more reasons than the card has lines for.
const REASONS = [['Coverage gap', 62], ['Signal quality', 55], ['Missing documents', 41], ['Site access', 28], ['Wrong location', 21], ['Power', 16], ['Uncategorized', 11], ['Late letter', 8]]
const reasonRow = ([label, n]) => [`cat:${label}`, label, n]

const AGE_BANDS = [['le_2w', '≤ 2 wk'], ['w2_4', '2–4 wk'], ['m1_2', '1–2 mo'], ['m2_3', '2–3 mo'], ['m3_6', '3–6 mo'], ['gt_6m', '> 6 mo'], ['no_date', 'No start date']]
const WT_AGE = [120, 96, 140, 88, 70, 41, 12]
const RJ_AGE = [18, 22, 40, 51, 66, 45, 0]

// Who has to follow up the open answers: more contractors than the card has lines for.
const HOLDERS = [['1', 'Kavir Towers', 176], ['2', 'Zagros Netco', 136], ['3', 'Alvand Link', 108], ['4', 'Arvand Com', 85], ['5', 'Sahand Net', 40], ['6', 'Karun Telecom', 14], ['', 'No contractor', 8]]

function remaining(stream) {
  const village = stream === 'village'
  const waiting = village
    ? [['w_both', 'No answer from either', 260], ['w_cra', 'No answer from CRA', 212], ['w_ict', 'No answer from ICT', 95]]
    : [['nf', 'No answer yet', 248], ['ir', 'No answer yet', 319]]
  const rejected = village
    ? [['r_ict', 'Rejected by ICT', 120], ['r_cra', 'Rejected by CRA', 84], ['r_both', 'Rejected by both', 38]]
    : REASONS.map(reasonRow)
  const holders = village ? [] : HOLDERS
  const row = (key, label, group, level, n) => ({ key, label, group, level, ...c(n) })
  const sum = (rows) => rows.reduce((s, r) => s + r[2], 0)
  const rows = [
    row('wt', 'No answer yet', 'wt', 'grp', sum(waiting)), ...waiting.map(([k, l, n]) => row(k, l, 'wt', 'sub', n)),
    row('rj', 'Rejected', 'rj', 'grp', sum(rejected)), ...rejected.map(([k, l, n]) => row(k, l, 'rj', 'sub', n)),
  ]
  const share = (n, total, band) => c(Math.round((band * n) / total))
  const ages = AGE_BANDS.map(([key, label], i) => ({
    key, label,
    counts: {
      wt: c(WT_AGE[i]), rj: c(RJ_AGE[i]),
      ...Object.fromEntries(waiting.map(([k, , n]) => [k, share(n, sum(waiting), WT_AGE[i])])),
      ...Object.fromEntries(rejected.map(([k, , n]) => [k, share(n, sum(rejected), RJ_AGE[i])])),
      ...Object.fromEntries(holders.map(([k, , n]) => [`wt:${k}`, share(n, sum(waiting), WT_AGE[i])])),
    },
  }))
  const authority = REASONS.map(reasonRow).map(([k, l, n]) => row(k, l, 'rj', 'sub', n))
  return { rows, ages, by_authority: village ? { ict: authority, cra: authority } : null, waiting_by: village ? null : { key: 'contractor', rows: holders.map(([key, label, n]) => ({ key, label, ...c(n) })) } }
}

function stream(key) {
  const p = periods()[8]
  const dt = p.cum_dt_done.villages
  const ok = p.cum_approved[key].villages
  const waiting = 567
  return { dt_done: c(dt), approved: c(ok), remaining: c(dt - ok), waiting: c(waiting), rejected: c(dt - ok - waiting) }
}

export const accxDashboard = {
  year: 1405, as_of_today: true, status_today_only: false,
  today: { year: 1405, month: 9, day: 18, days_in_month: 30 },
  totals: { on_air: c(13400), dt_done_today: c(12036), streams: { village: stream('village'), ict: stream('ict'), cra: stream('cra') } },
  periods: periods(),
  remaining: { village: remaining('village'), ict: remaining('ict'), cra: remaining('cra') },
  plans_available: true,
  provinces: [{ id: 1, name: 'Kerman' }, { id: 2, name: 'Sistan & Baluchestan' }],
  contractors: [{ id: 1, name: 'Kavir Towers' }, { id: 2, name: 'Zagros Netco' }],
  cra_regions: ['Azar', 'Central', 'North', 'North East', 'North West', 'South', 'South East', 'South West', 'West'],
  data_from: '2026-12-09T04:30:00',
  province_id: null,
  cra_region: null,
  contractor_id: null,
}

export const accxDrill = {
  root: 'remaining', stream: 'village', count: c(809), parent: c(12200),
  sections: [
    { key: 'state', title: 'By status', drillable: true, rows: [['wt', 'No answer yet', 567], ['rj', 'Rejected', 242]].map(([key, label, n]) => ({ key, label, ...c(n) })) },
    { key: 'sub', title: 'Where it is stuck', drillable: true, rows: [['w_both', 'No answer from either', 260], ['r_ict', 'Rejected by ICT', 120]].map(([key, label, n]) => ({ key, label, ...c(n) })) },
    { key: 'age', title: 'How long it has waited', drillable: true, rows: [['le_2w', '≤ 2 wk', 138], ['gt_6m', '> 6 mo', 86], ['no_date', 'No start date', 12]].map(([key, label, n]) => ({ key, label, ...c(n) })) },
    { key: 'province', title: 'By province', drillable: true, rows: Array.from({ length: 14 }, (_, i) => ({ key: String(i + 1), label: `Province ${i + 1}`, ...c(120 - i * 8) })) },
    { key: 'contractor', title: 'By contractor', drillable: true, rows: [['1', 'Kavir Towers', 420], ['2', 'Zagros Netco', 389]].map(([key, label, n]) => ({ key, label, ...c(n) })) },
  ],
}

/** GET /acceptance/dashboard/drill: CRA is cut by its regions, the rest by province. */
export function accxDrillFor(url) {
  const stream = new URL(url, 'http://localhost').searchParams.get('stream') ?? 'village'
  if (stream !== 'cra') return { ...accxDrill, stream }
  const region = { key: 'region', title: 'By CRA region', drillable: true, rows: [['South East', 431], ['South West', 210], ['North', 168]].map(([name, n]) => ({ key: name, label: name, ...c(n) })) }
  return { ...accxDrill, stream, sections: accxDrill.sections.filter(({ key }) => key !== 'sub').map((section) => (section.key === 'province' ? region : section)) }
}

/** GET /acceptance/dashboard/villages: 230 villages, a page at a time. */
export function accxVillages(url) {
  const query = new URL(url, 'http://localhost').searchParams
  const [limit, offset] = [Number(query.get('limit') ?? 100), Number(query.get('offset') ?? 0)]
  const total = 230
  return {
    total,
    rows: Array.from({ length: Math.min(limit, total - offset) }, (_, i) => offset + i + 1).map((n) => ({
      id: n, village_code: `V-${1000 + n}`, village_name: `Village ${n}`, site_code: `KRM-${200 + n}`, province: 'Kerman',
      contractor: 'Kavir Towers', dt_date: '1405/05/12', ict_status: 'Approved', ict_reason: null, ict_date: '1405/06/20',
      cra_status: 'No answer yet', cra_reason: null, cra_date: null, days_waiting: 300 - n,
    })),
  }
}

function planStream(i, key) {
  const future = i > 8
  const actual = future ? null : OK[key][i]
  const expected = future ? null : i === 8 ? Math.floor((IP[i] * 18) / 30) : IP[i]
  const cExpected = future ? null : i === 8 ? Math.floor((CP[i] * 18) / 30) : CP[i]
  let cum = START.ok[key]
  for (let j = 0; j < i; j += 1) cum += IP[j]
  return {
    approved: actual, approved_cumulative: null,
    internal_plan: IP[i], internal_plan_cumulative: cum + IP[i],
    contractor_plan: CP[i], contractor_plan_cumulative: null,
    internal_actual: actual, contractor_actual: actual,
    internal_gap: actual == null ? null : actual - IP[i], contractor_gap: actual == null ? null : actual - CP[i],
    internal_expected_today: expected, contractor_expected_today: cExpected,
  }
}

export const accxProgress = {
  today: { shamsi_year: 1405, shamsi_month: 9, day: 18, days_in_month: 30 },
  plans_available: true,
  internal_visible: true,
  years: [1405, 1404],
  months: MONTHS.map((name, i) => ({
    shamsi_year: 1405, shamsi_month: i + 1, label: name, is_current: i === 8, is_future: i > 8, days_in_month: i < 6 ? 31 : 30,
    village: planStream(i, 'village'), ict: planStream(i, 'ict'), cra: planStream(i, 'cra'),
  })),
}
