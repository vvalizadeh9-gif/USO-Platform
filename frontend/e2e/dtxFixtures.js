// Example payloads for the UEP-45 Drive Test dashboard, shaped like
// GET /drive-test/dashboard and /drive-test/dashboard/drill. Numbers are
// made up; only the shape matters to the layout tests.
const MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand']
const c = (sites) => ({ sites, villages: Math.round(sites * 2.3) })
const ON = [128, 146, 152, 163, 171, 179, 186, 190, 64]
const DN = [96, 121, 136, 148, 159, 171, 183, 190, 82]
const PLAN = [140, 150, 165, 175, 185, 195, 205, 210, 215, 220, 225, 230]

function periods() {
  let cumOn = 5200
  let cumDn = 4400
  return MONTHS.map((name, i) => {
    const future = i > 8
    const on = future ? 0 : ON[i]
    const dn = future ? 0 : DN[i]
    const start = cumOn - cumDn
    cumOn += on
    cumDn += dn
    return {
      year: 1405, month: i + 1, label: `${name} 1405`, future, is_open: i === 8,
      on_air: c(on), dt_done: c(dn), plan: PLAN[i],
      cum_on_air: c(cumOn), cum_dt_done: c(cumDn), pending_start: c(start), pending_end: c(cumOn - cumDn), basket: null,
    }
  })
}

const CATS = [['Temp Power', 64], ['MS', 51], ['Parked', 38], ['CPG Project', 22], ['NWG R&D', 12], ['Huawei Cleanup', 7]]
const HOLDERS = [[1, 'Kavir Towers', 120], [2, 'Zagros Netco', 92], [3, 'Alvand Link', 74], [4, 'Arvand Com', 60], [5, 'Sahand Net', 43]]
const BANDS = [['lte_1w', 'Up to 1 week'], ['w1_2', '1–2 weeks'], ['w2_3', '2–3 weeks'], ['w3_1m', '3 weeks – 1 month'], ['m1_2', '1–2 months'], ['gt_2m', 'More than 2 months'], ['no_date', 'No start date']]
const OG_AGE = [45, 62, 58, 50, 84, 80, 10]
const AGE = [[40, 22, 6], [33, 30, 8], [25, 28, 11], [20, 25, 14], [44, 41, 60], [38, 39, 95], [10, 5, 0]]

export const dtxDashboard = {
  year: 1405, as_of_today: true, status_today_only: false,
  today: { year: 1405, month: 9, day: 18, days_in_month: 30 },
  totals: { on_air: c(6579), dt_done: c(5786), pending: c(793), not_started: c(210), ongoing: c(389), problematic: c(194) },
  periods: periods(),
  unplaced: c(0),
  pending: {
    states: { ns: c(210), og: c(389), pr: c(194) },
    categories: CATS.map(([name, n]) => ({ name, ...c(n) })),
    contractors: HOLDERS.map(([id, name, n]) => ({ id, name, ...c(n) })),
    ages: BANDS.map(([key, label], i) => ({
      key, label,
      counts: {
        ns: c(AGE[i][0]), og: c(OG_AGE[i]), pr: c(AGE[i][2]),
        ...Object.fromEntries(CATS.map(([name, n]) => [`pr:${name}`, c(Math.round((AGE[i][2] * n) / 194))])),
        ...Object.fromEntries(HOLDERS.map(([id, , n]) => [`og:${id}`, c(Math.round((OG_AGE[i] * n) / 389))])),
      },
    })),
  },
  plan_available: true,
  data_from: '2026-12-09T04:30:00Z',
  provinces: [{ id: 1, name: 'Kerman' }, { id: 2, name: 'Sistan & Baluchestan' }],
  contractors: [{ id: 1, name: 'Kavir Towers' }, { id: 2, name: 'Zagros Netco' }],
  province_id: null,
  contractor_id: null,
}

/** The server names the first hundred sites, the longest wait first. */
const drillSites = Array.from({ length: 100 }, (_, i) => ({
  id: 700 + i, site_code: `KR${1040 + i * 7}`, province: ['Kerman', 'Sistan & Baluchestan', 'Gilan'][i % 3], state: ['pr', 'og', 'ns'][i % 3], days: 214 - i * 2, tested_on: null,
}))

export const dtxDrill = {
  root: 'pending', status_today_only: false, count: c(793), parent: c(6579), sites: drillSites,
  sections: [
    { key: 'province', title: 'By province', drillable: true, rows: Array.from({ length: 14 }, (_, i) => ({ key: String(i + 1), label: `Province ${i + 1}`, ...c(120 - i * 8) })) },
    { key: 'state', title: 'By status', drillable: true, rows: [['ns', 'Not started', 210], ['og', 'Ongoing', 389], ['pr', 'Problematic', 194]].map(([key, label, n]) => ({ key, label, ...c(n) })) },
    { key: 'age', title: 'How long it has waited', drillable: false, rows: BANDS.slice(0, 6).map(([key, label], i) => ({ key, label, ...c(AGE[i][0] + AGE[i][1] + AGE[i][2]) })) },
  ],
}

// One contractor in force: the basket closes every month
// (start + new - tested - moved = end, which is the next month's start).
const NEW = [30, 26, 34, 28, 31, 25, 29, 33, 18]
const OUT = [22, 27, 25, 30, 24, 29, 26, 31, 14]
const MOVED = [0, 0, 3, 0, 0, 0, 2, 0, 1]
function basketPeriods() {
  let held = 96
  let onAir = 610
  let tested = 514
  return MONTHS.map((name, i) => {
    const [came, done, moved] = [NEW, OUT, MOVED].map((list) => list[i] ?? 0)
    const start = held
    held += came - done - moved
    onAir += came - moved
    tested += done
    return {
      ...dtxDashboard.periods[i], on_air: c(came), dt_done: c(done), plan: [28, 28, 30, 30, 30, 30, 32, 32, 32, 34, 34, 34][i],
      cum_on_air: c(onAir), cum_dt_done: c(tested), pending_start: c(start), pending_end: c(held),
      basket: { start: c(start), new: c(came), tested: c(done), moved: c(moved), end: c(held) },
    }
  })
}
const own = basketPeriods()
const HELD = own.at(-1).pending_end.sites
export const dtxContractor = {
  ...dtxDashboard,
  totals: { on_air: c(850 + HELD), dt_done: c(850), pending: c(HELD), not_started: c(20), ongoing: c(HELD - 38), problematic: c(18) },
  periods: own,
  pending: { ...dtxDashboard.pending, contractors: dtxDashboard.pending.contractors.slice(0, 1) },
  contractors: dtxDashboard.contractors.slice(0, 1),
  contractor_id: 1,
}

/** What the server answers for a year, and for one contractor. */
export function dtxFor(url, user) {
  const query = new URL(url, 'http://x').searchParams
  const base = user?.role?.name === 'Contractor' ? dtxContractor
    : query.has('contractor_id') ? { ...dtxContractor, contractors: dtxDashboard.contractors } : dtxDashboard
  const year = query.get('year')
  if (year === 'all') return allYears(base)
  if (!year || Number(year) === base.today.year) return base
  return pastYear(base, Number(year))
}

/** Every month closed, the status still today's. */
export function pastYear(base, year) {
  return {
    ...base, year, as_of_today: false, status_today_only: true,
    periods: base.periods.map((p, i) => ({
      ...p, year, label: `${MONTHS[i]} ${year}`, future: false, is_open: false,
      ...(p.future ? { on_air: c(150), dt_done: c(140) } : {}),
    })),
  }
}

export function allYears(base) {
  return {
    ...base, year: null,
    periods: Array.from({ length: 9 }, (_, i) => ({
      ...base.periods[i], year: 1397 + i, month: null, label: String(1397 + i), is_open: i === 8, future: false,
      plan: i > 6 ? 200 : null,
    })),
  }
}
