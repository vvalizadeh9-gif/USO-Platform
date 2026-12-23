// The columns of a dashboard's month chart: { year, month, label, future, is_open }.

/** The month in focus: the picked one, else the open month, else the last past one. */
export function resolveFocus(picked, periods) {
  if (picked != null && picked < periods.length) return picked
  const open = periods.findIndex((p) => p.is_open)
  if (open >= 0) return open
  return Math.max(0, periods.map((p) => !p.future).lastIndexOf(true))
}

export const periodKey = (p) => `${p.year}-${String(p.month).padStart(2, '0')}`

/** ?month=1405-07 as an index into the periods, or null. */
export function monthIndex(value, periods) {
  const i = periods.findIndex((p) => p.month != null && periodKey(p) === value)
  return i >= 0 ? i : null
}

/** A month's facts as its button's name. */
export const spoken = (title, facts) =>
  `${title}. ${facts.map(({ label, value }) => (value == null ? label : `${label} ${value}`)).join(', ')}.`
