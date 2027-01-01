// Insights, Contractors (UEP-100): what the page shows from
// GET /contractor-progress, and what its address keeps.

export const VIEWS = [
  { value: 'progress', label: 'Progress' },
  { value: 'late', label: 'Late work' },
  { value: 'monthly', label: 'Monthly' },
]

export const STEPS = [
  { key: 'dt', title: 'Drive test', unit: 'sites', legend: [['is-done', 'Done'], ['', 'Assigned']], days: 'Assigned to tested' },
  { key: 'ict', title: 'ICT approval', unit: 'villages', legend: [['is-done', 'Approved'], ['is-late', 'Rejected'], ['', 'Waiting']], days: 'Tested to ICT approval' },
  { key: 'cra', title: 'CRA approval', unit: 'villages', legend: [['is-done', 'Approved'], ['', 'Waiting']], days: 'Tested to CRA approval' },
  { key: 'both', title: 'ICT and CRA approval', unit: 'villages', legend: [['is-done', 'Approved'], ['', 'Waiting']], days: 'Tested to both approvals' },
]

const MONTHS = ['Far', 'Ord', 'Kho', 'Tir', 'Mor', 'Sha', 'Meh', 'Aba', 'Aza', 'Dey', 'Bah', 'Esf']
export const BANDS = ['0 to 7 days', '8 to 30 days', '31 to 90 days', 'Over 90 days']

export const readView = (params) => ({
  view: VIEWS.some((v) => v.value === params.get('view')) ? params.get('view') : 'progress',
  who: params.get('contractor') ?? '',
})

export const writeView = ({ view, who }) => ({
  ...(view === 'progress' ? {} : { view }),
  ...(who ? { contractor: who } : {}),
})

export const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : null)
export const showPercent = (value) => (value == null ? 'None' : `${value}%`)

/** The contractor in the address, or null when it names none of them. */
export const chosenId = (data, who) => data.contractors.find((c) => String(c.id) === who)?.id ?? null

export const nameOf = (data, id) => data.contractors.find((c) => c.id === id)?.name ?? ''

/** One step's rows with the contractor's name and share done. */
export function progressRows(data, step) {
  return data.steps[step].rows.map((row) => ({ ...row, name: nameOf(data, row.id), share: percent(row.done, row.total) }))
}

export function overallShare(rows) {
  return percent(rows.reduce((n, r) => n + r.done, 0), rows.reduce((n, r) => n + r.total, 0))
}

/** Slower than all contractors together, by more than a quarter. */
const SLOW = 1.25
export const isSlow = (days, average) => days != null && average != null && days > average * SLOW

/** Most late first, then most waiting. */
export function lateRows(data, step) {
  return progressRows(data, step).sort((a, b) => b.late - a.late || b.waiting - a.waiting || a.name.localeCompare(b.name))
}

/** The twelve months of one step, for one contractor or (null) all of them.
 * A month with no plan has `plan` null; one before approvals were recorded has
 * `done` null. */
export function monthRows(data, step, id) {
  const by = data.monthly[step]
  const ids = id == null ? data.contractors.map((c) => c.id) : [id]
  return data.months.map((month, i) => {
    const plans = ids.map((c) => by[c]?.plan[i]).filter((n) => n != null)
    const recorded = month.recorded[step]
    const done = recorded ? ids.reduce((n, c) => n + (by[c]?.done[i] ?? 0), 0) : null
    const plan = plans.length ? plans.reduce((n, p) => n + p, 0) : null
    return {
      key: `${month.year}-${month.month}`,
      label: MONTHS[month.month - 1],
      title: `${MONTHS[month.month - 1]} ${month.year}`,
      open: i === data.months.length - 1,
      done,
      plan,
      missed: done != null && plan != null && plan > done ? plan - done : 0,
    }
  })
}
