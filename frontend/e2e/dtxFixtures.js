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
      cum_on_air: c(cumOn), cum_dt_done: c(cumDn), pending_start: c(start), pending_end: c(cumOn - cumDn),
    }
  })
}

const CATS = [['Temp Power', 64], ['MS', 51], ['Parked', 38], ['CPG Project', 22], ['NWG R&D', 12], ['Huawei Cleanup', 7]]
const BANDS = [['lte_1w', 'Up to 1 week'], ['w1_2', '1–2 weeks'], ['w2_3', '2–3 weeks'], ['w3_1m', '3 weeks – 1 month'], ['m1_2', '1–2 months'], ['gt_2m', 'More than 2 months'], ['no_date', 'No start date']]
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
    ages: BANDS.map(([key, label], i) => ({
      key, label,
      counts: {
        ns: c(AGE[i][0]), og: c(AGE[i][1]), pr: c(AGE[i][2]),
        ...Object.fromEntries(CATS.map(([name, n]) => [`pr:${name}`, c(Math.round((AGE[i][2] * n) / 194))])),
      },
    })),
  },
  plan_available: true,
  provinces: [{ id: 1, name: 'Kerman' }, { id: 2, name: 'Sistan & Baluchestan' }],
  contractors: [{ id: 1, name: 'Kavir Towers' }, { id: 2, name: 'Zagros Netco' }],
  province_id: null,
  contractor_id: null,
}

export const dtxDrill = {
  root: 'pending', status_today_only: false, count: c(793), parent: c(6579),
  sections: [
    { key: 'state', title: 'By status', drillable: true, rows: [['ns', 'Not started', 210], ['og', 'Ongoing', 389], ['pr', 'Problematic', 194]].map(([key, label, n]) => ({ key, label, ...c(n) })) },
    { key: 'age', title: 'How long it has waited', drillable: false, rows: BANDS.slice(0, 6).map(([key, label], i) => ({ key, label, ...c(AGE[i][0] + AGE[i][1] + AGE[i][2]) })) },
    { key: 'province', title: 'By province', drillable: true, rows: Array.from({ length: 14 }, (_, i) => ({ key: String(i + 1), label: `Province ${i + 1}`, ...c(120 - i * 8) })) },
  ],
}
