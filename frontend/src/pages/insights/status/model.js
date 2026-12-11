// Status (UEP-48): the display rules, kept out of the components so each can
// be tested alone. The server counts; nothing here computes a measure.

export const TABS = [
  { id: 'why', label: 'Why not done' },
  { id: 'holders', label: 'Who holds it' },
  { id: 'national', label: 'Against national' },
]
export const tabOf = (value) => (TABS.some((t) => t.id === value) ? value : 'why')

/** The three boxes, in order. */
export const COLUMNS = [
  { key: 'dt', title: 'Drive test not done', short: 'DT not done' },
  { key: 'ict', title: 'ICT not approved', short: 'ICT not approved' },
  { key: 'cra', title: 'CRA not approved', short: 'CRA not approved' },
]
export const columnTitle = (key) => COLUMNS.find((c) => c.key === key)?.title ?? key

/** The five chain cards (a contractor keeps the UEP-43a chain). */
const STAFF_CHAIN = ['assigned', 'on_air', 'dt_done', 'ict_approved', 'cra_approved']
const CARD_LABELS = {
  assigned: 'Total villages', on_air: 'On air', dt_done: 'DT done',
  ict_approved: 'ICT approved', cra_approved: 'CRA approved', both_approved: 'Approved by both',
}
const CARD_TONES = { on_air: 'air', dt_done: 'done', ict_approved: 'done', cra_approved: 'done', both_approved: 'done' }

export function chainCards(chain = [], own = false) {
  const wanted = own ? chain : chain.filter((c) => STAFF_CHAIN.includes(c.key))
  return wanted.map((c) => ({
    key: c.key,
    label: own && c.key === 'assigned' ? c.label : CARD_LABELS[c.key] ?? c.label,
    villages: c.villages,
    sites: c.sites,
    pct: c.pct_total,
    vsNational: c.national_pct == null || c.pct_total == null ? null : Math.round((c.pct_total - c.national_pct) * 10) / 10,
    tone: CARD_TONES[c.key] ?? 'mute',
  }))
}

/** "+3.2 vs national", "−1 vs national". */
export function fmtVs(points) {
  if (points == null) return null
  const sign = points > 0 ? '+' : points < 0 ? '−' : '±'
  return `${sign}${Math.abs(points)} vs national`
}

/** Warm ramp: sand for not started / not filed, red for problems and
 * rejections, orange for everything moving or in review. */
const NOT_STARTED = new Set(['Not started', 'Not sent to ICT yet'])
export function reasonTone(row) {
  if (row.tone === 'bad') return 'pr'
  if (NOT_STARTED.has(row.reason)) return 'ns'
  return 'og'
}

/** A box's rows, one per reason (Why not done has no By owner any more):
 * a reason held by two owners is one row, its villages summed and its oldest
 * wait the older of the two. Most villages first. */
export function reasonRows(column) {
  const by = new Map()
  for (const row of column?.rows ?? []) {
    const seen = by.get(row.reason)
    if (!seen) {
      by.set(row.reason, { reason: row.reason, villages: row.villages, oldest: row.oldest_days, tone: reasonTone(row), note: row.note })
    } else {
      seen.villages += row.villages
      seen.oldest = Math.max(seen.oldest ?? -1, row.oldest_days ?? -1)
      if (seen.oldest < 0) seen.oldest = null
    }
  }
  return [...by.values()].sort((a, b) => b.villages - a.villages || a.reason.localeCompare(b.reason))
}

/** Sort the Who holds it rows by a column; ties by name. */
export function sortRows(rows, key = 'total', dir = -1) {
  const value = (r) => (r[key] == null ? -1 : r[key])
  return [...rows].sort((a, b) => dir * (value(a) - value(b)) || a.label.localeCompare(b.label))
}

/** A count cell's tint on the warm ramp: its share of the column's maximum. */
export function tintOf(value, max) {
  if (!value || !max) return 0
  return Math.round((value * 100) / max)
}

export function columnMax(rows, key) {
  return rows.reduce((m, r) => Math.max(m, r[key] || 0), 0)
}

// ----- The side panel's filters ------------------------------------------

export const FILTER_KEYS = ['col', 'reason', 'province', 'region', 'contractor', 'coordinator', 'rm']

/** Add (or replace) one filter. */
export function addFilter(filters, key, value) {
  return [...filters.filter((f) => f.key !== key), { key, value }]
}

/** Remove one; removing the stage also removes the reason inside it. */
export function removeFilter(filters, key) {
  return filters.filter((f) => f.key !== key && !(key === 'col' && f.key === 'reason'))
}

/** The `f` query values the server reads: col:dt, reason:Not started, … */
export function filterParams(filters) {
  return filters.map((f) => `${f.key}:${f.value}`)
}

/** What a click on Status opens: a box reason, a holder's cell, a sub-row. */
export function panelFiltersFor({ column, reason, groupBy, key, province }) {
  const out = []
  if (column) out.push({ key: 'col', value: column })
  if (reason) out.push({ key: 'reason', value: reason })
  if (province) out.push({ key: 'province', value: province })
  if (groupBy && key != null) out.push({ key: groupBy, value: key })
  return out
}

/** A panel section shows its first 8 rows, then "+n more". */
export const SECTION_ROWS = 8
export function sectionView(rows) {
  return { shown: rows.slice(0, SECTION_ROWS), more: Math.max(0, rows.length - SECTION_ROWS) }
}

// ----- Scope -------------------------------------------------------------

export function parseScope(text) {
  if (!text || text === 'country') return null
  const at = text.indexOf(':')
  return at > 0 ? { lens: text.slice(0, at), key: text.slice(at + 1) } : null
}
export const scopeText = (scope) => (scope ? `${scope.lens}:${scope.key}` : null)

const LENS_NAMES = { province: 'Province', region: 'CRA region', contractor: 'Contractor', coordinator: 'Coordinator', rm: 'RM' }

/** The filter button's summary: "Villages · Whole country",
 * "Villages · My area · A. Karimi", "Villages · Contractor · RP-Alpha". */
export function scopeSummary({ scope, comparer, own, ownLabel, provinceLabel = (k) => k }) {
  if (own) return 'Villages · My work'
  if (!scope) return comparer ? 'Villages · Whole country' : `Villages · My area${ownLabel ? ` · ${ownLabel}` : ''}`
  const name = scope.lens === 'province' ? provinceLabel(scope.key) : scope.key
  return `Villages · ${comparer ? LENS_NAMES[scope.lens] ?? scope.lens : 'My area'} · ${name}`
}

/** Against national's query: the scope as lens and key, and the breakdown. */
export function nationalQuery(scope, breakdown) {
  return {
    ...(scope ? { lens: scope.lens, key: scope.key } : {}),
    ...(breakdown ? { breakdown } : {}),
  }
}
