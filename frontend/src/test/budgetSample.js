// Budget (UEP-92) for the tests: made-up amounts that keep the rules of the
// server, so every year balances and the provinces add up to the years.
const YEARS = [1396, 1397, 1398, 1399, 1400, 1401, 1402, 1403, 1404, 1405]
const BUDGET = [300, 2000, 2100, 2600, 9000, 12000, 16000, 24000, 30000, 14000]
const SITE = [0, 200, 1800, 3400, 6000, 8000, 17000, 29000, 21000, 1500]
const EXTRA = [0, 0, 150, 500, 700, 900, 3000, 5000, 4000, 300]
const RAISE = 1.2
const PROVINCES = [['کرمان', 0.4], ['فارس', 0.25], ['گیلان', 0.2], ['تهران', 0.15]]
const DONE = { dt: 0.9, ok: 0.6, dep: 0.2 }
const jobs = (amount) => Math.round(amount / 30)

function rowsOf() {
  const rows = []
  YEARS.forEach((year, i) => {
    const before = rows[i - 1], budget = BUDGET[i], came_in = before ? before.next * RAISE : 0
    const due = SITE[i] + EXTRA[i] + came_in, over = Math.max(0, due - budget)
    const sent_back = Math.min(over, before ? before.budget - before.own : 0), next = over - sent_back, own = due - over
    if (before) Object.assign(before, { took_back: sent_back, took_count: jobs(sent_back), used: before.own + sent_back, left: before.budget - before.own - sent_back })
    rows.push({
      year, budget, site_cost: SITE[i], extra_cost: EXTRA[i], jobs: jobs(SITE[i]), came_in, came_count: jobs(came_in), came_used: Math.min(came_in, own),
      raised: before ? before.next * (RAISE - 1) : 0, own, left: budget - own, sent_back, sent_count: jobs(sent_back), next, next_count: jobs(next), took_back: 0, took_count: 0, used: own,
    })
  })
  return rows
}
const steps = (asg, used, extra) => {
  const amounts = (all, assigned) => ({ asg: assigned, air: all, dt: all * DONE.dt, ok: all * DONE.ok, dep: all * DONE.dep })
  return { ...amounts(used, asg), extra: amounts(extra, extra), jobs: jobs(used) }
}
const scaled = (s, k) => ({ ...Object.fromEntries(['asg', 'air', 'dt', 'ok', 'dep'].map((key) => [key, s[key] * k])), extra: Object.fromEntries(Object.entries(s.extra).map(([key, v]) => [key, v * k])), jobs: Math.round(s.jobs * k) })
const total = (list, key) => list.reduce((t, x) => t + x[key], 0)

export function budgetSample() {
  const rows = rowsOf(), years = rows.map((r, i) => steps(SITE[i] + EXTRA[i], r.used, Math.min(EXTRA[i], r.used)))
  const all = steps(total(years, 'asg'), total(rows, 'used'), years.reduce((t, y) => t + y.extra.air, 0))
  return {
    ready: true, current_year: 1405, years: YEARS, rows, steps: { total: all, years },
    provinces: Object.fromEntries(PROVINCES.map(([name, part]) => [name, { total: scaled(all, part), years: years.map((y) => scaled(y, part)) }])),
    to_check: [{ what: 'No row in the price book', count: 4, amount: 0 }],
  }
}

const file = (id, filename, summary, taken_out = false) => ({ id, filename, summary, rows: 10, by: 'Sara Ahmadi', at: '2026-12-01T08:00:00Z', taken_out })
export const budgetSources = () => [
  { source: 'allocated', name: 'Allocated budget', template: 'UEP_allocated_budget.xlsx', files: [file(3, 'budget-1405.xlsx', '10 years, 112.0 T'), file(1, 'budget-1404.xlsx', '9 years, 98.0 T')] },
  { source: 'prices', name: 'Price book', template: 'UEP_price_book.xlsx', files: [file(2, 'prices.xlsx', '6 resolutions, 78 price rows')] },
  { source: 'extra', name: 'Extra costs', template: 'UEP_extra_costs.xlsx', files: [] },
  { source: 'depreciated', name: 'ICT depreciated list', template: 'UEP_ict_depreciated.xlsx', files: [] },
].map((s) => ({ ...s, current: s.files[0] ?? null }))

export const budgetPreview = (more = {}) => ({
  source: 'allocated', name: 'Allocated budget', filename: 'new.xlsx', digest: 'd1', rows: 11, new: 1, changed: 2, removed: 0,
  before: '10 years, 112.0 T', after: '11 years, 130.0 T', same_file: false, error_count: 0, errors: [], warnings: [], ...more,
})
