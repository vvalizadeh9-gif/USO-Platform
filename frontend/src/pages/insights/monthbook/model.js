// Month book (UEP-48): the display rules. Every number comes from the server,
// frozen at month end and never recalculated.

export const DEFAULT_MEASURE = 'fully_approved'

/** Bars for the strip: one per month, its height a share of the tallest. */
export function stripBars(months = [], measure = DEFAULT_MEASURE) {
  const max = months.reduce((m, x) => Math.max(m, x.flow?.[measure] ?? 0), 0)
  return months.map((m) => {
    const value = m.flow?.[measure] ?? null
    return { ...m, value, height: max && value ? Math.max(4, Math.round((value * 100) / max)) : 0 }
  })
}

/** Which month is open, and which (if any) it is compared with. A plain
 * click opens a month and drops the comparison; shift-click compares with
 * the one open (a second shift-click on it, or on the open one, drops it). */
export function selectMonth(current, key, shift) {
  if (!shift || !current.month) return { month: key, compare: null }
  if (key === current.month || key === current.compare) return { ...current, compare: null }
  return { ...current, compare: key }
}

const fmtDay = (iso) => {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('en-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' })
      .format(new Date(iso)).replace(/\s*AP$/, '')
  } catch {
    return iso.slice(0, 10)
  }
}

/** The lock line over the report. */
export function lockNote(view) {
  if (!view) return ''
  const label = view.month?.label ?? ''
  if (view.open) return `Open: freezes on ${fmtDay(view.month?.last_day)} at 23:59 Tehran time`
  if (!view.frozen) return `Closed, not frozen yet: the nightly job freezes ${label}`
  if (view.backfilled) return `Rebuilt on ${fmtDay(view.frozen_at)} from the data then. Never recalculated since.`
  return `Frozen at the end of ${label}, 23:59 Tehran time. Never recalculated.`
}

/** "+12" / "−4" / "±0"; null when either side is missing. */
export function fmtChange(now, then) {
  if (now == null || then == null) return null
  const d = now - then
  if (d === 0) return '±0'
  return `${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('en-US')}`
}

/** "Gap −120" against PIP, or "No PIP" (On air has none). */
export function fmtGap(gap) {
  if (gap == null) return null
  if (gap === 0) return 'On plan'
  return `${gap > 0 ? '+' : '−'}${Math.abs(gap).toLocaleString('en-US')} vs PIP`
}

/** The five tiles, each with its change against the compared month. */
export function tilesWith(view, other) {
  const then = new Map((other?.tiles ?? []).map((t) => [t.key, t]))
  return (view?.tiles ?? []).map((t) => ({ ...t, change: other ? fmtChange(t.value, then.get(t.key)?.value) : null }))
}

/** Who delivered it: contractors by points, with "Points then" when
 * comparing (a contractor absent then reads 0). */
export function deliveredRows(view, other) {
  const then = new Map((other?.delivered ?? []).map((r) => [r.name, r.points]))
  return (view?.delivered ?? []).map((r) => ({ ...r, pointsThen: other ? then.get(r.name) ?? 0 : null }))
}

export const unitOf = (tile) => (tile.unit === 'sites' ? 'sites' : 'villages')
