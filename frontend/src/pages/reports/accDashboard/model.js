// Pure helpers for the Acceptance dashboard (UEP-46): streams, labels and the
// mapping from a selection to the existing /acceptance/sites list. Formatting
// and the unit helpers are the Drive Test dashboard's (UEP-45).
export { fmt, nice, pct, val } from '../../drivetest/dashboard/model'

/** The tabs, in the order `acceptance/model.js` STREAMS defines them. */
export const STREAMS = [
  { key: 'village', label: 'Fully accepted', authority: null, approved: 'Fully accepted', waiting: 'Waiting for feedback', rejected: 'Rejected' },
  { key: 'ict', label: 'ICT', authority: 'ICT', approved: 'ICT approved', waiting: 'Waiting for ICT', rejected: 'Rejected by ICT' },
  { key: 'cra', label: 'CRA', authority: 'CRA', approved: 'CRA approved', waiting: 'Waiting for CRA', rejected: 'Rejected by CRA' },
]
export const streamOf = (key) => STREAMS.find((s) => s.key === key) ?? STREAMS[0]

export const ROOTS = {
  dtdone: { label: 'DT done', color: 'var(--done)', metric: 'dt_done' },
  approved: { label: 'Approved', color: 'var(--ok)', metric: 'approved' },
  remaining: { label: 'Remaining', color: 'var(--pending)', metric: 'remaining' },
  waiting: { label: 'Waiting', color: 'var(--og)', metric: 'remained' },
  rejected: { label: 'Rejected', color: 'var(--pr)', metric: 'rejected' },
}

/** Row colour by key: waiting keys orange (not filed sand), rejected red. */
export function rowColor(key) {
  if (key === 'ok') return 'var(--ok)'
  if (key === 'nf') return 'var(--ns)'
  if (key === 'wt' || key === 'ir' || key.startsWith('w_')) return 'var(--og)'
  if (key === 'rj' || key.startsWith('r_') || key.startsWith('reason:')) return 'var(--pr)'
  return 'var(--pending)'
}

/** A remaining-list row as drill filters (group rows filter by state). */
export function rowFilters(row) {
  const state = { key: 'state', value: row.group, label: row.group === 'wt' ? 'Waiting' : 'Rejected' }
  if (row.level === 'grp') return [state]
  if (row.key.startsWith('cat:')) return [state, { key: 'cat', value: row.key.slice(4), label: row.label }]
  if (row.key.startsWith('reason:')) return [state, { key: 'reason', value: row.key.slice(7), label: row.label }]
  return [state, { key: 'sub', value: row.key, label: row.label }]
}

/** Query params for both dashboard endpoints. */
export function scopeParams({ year, provinceId, contractorId }) {
  const p = {}
  if (year) p.year = year
  if (provinceId != null) p.province_id = provinceId
  if (contractorId != null) p.contractor_id = contractorId
  return p
}

/** The /acceptance/sites params for a drill: the root's metric and the
 * stream's authority, plus the province and contractor in the path. Status
 * and reason have no list filter, so the list is the root's whole figure. */
export function siteListParams(root, stream, filters, scope) {
  const p = { metric: ROOTS[root].metric }
  const authority = streamOf(stream).authority
  if (authority && root !== 'dtdone') p.authority = authority
  const state = filters.find((f) => f.key === 'state')
  if (state && root === 'remaining') p.metric = state.value === 'wt' ? 'remained' : 'rejected'
  if (scope.provinceId != null) p.province_id = scope.provinceId
  if (scope.contractorId != null) p.contractor_id = scope.contractorId
  for (const { key, value } of filters) {
    if (key === 'province' && value) p.province_id = value
    if (key === 'contractor' && value) p.contractor_id = value
  }
  return p
}

/** Remaining at the end of a column, and at its start, in one stream. */
export function remainingOf(period, stream, unit) {
  const end = (period.cum_dt_done[unit] ?? 0) - (period.cum_approved[stream][unit] ?? 0)
  const change = (period.dt_done[unit] ?? 0) - (period.approved[stream][unit] ?? 0)
  return { start: end - change, change, end }
}

/** The month-in-focus default: the open month, else the last past one. */
export function resolveFocus(focus, periods) {
  if (focus != null && focus < periods.length) return focus
  const open = periods.findIndex((p) => p.is_open)
  if (open >= 0) return open
  return Math.max(0, periods.map((p) => !p.future).lastIndexOf(true))
}

/** The /progress month for a dashboard period, or undefined. */
export const planMonth = (progress, period) =>
  progress?.months?.find((m) => m.shamsi_year === period.year && m.shamsi_month === period.month)
