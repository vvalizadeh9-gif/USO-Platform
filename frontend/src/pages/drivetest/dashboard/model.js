// Pure helpers for the Drive Test dashboard (UEP-45): formatting, the status
// palette, and the mapping from a details-panel selection to the site list.
import { siteListLink } from '../links'

export const fmt = (n) => Math.round(n || 0).toLocaleString('en-US')
export const pct = (part, whole) => `${whole ? Math.round((part / whole) * 100) : 0}%`

/** A round axis maximum at or above `m`. */
export function nice(m) {
  const e = 10 ** Math.floor(Math.log10(m || 1))
  const f = m / e
  return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x >= f) * e
}

/** The value of a {sites, villages} count in the chosen unit. */
export const val = (count, unit) => (count ? count[unit] : 0)
export const unitWord = (unit) => (unit === 'villages' ? 'villages' : 'sites')

export const STATES = {
  ns: { label: 'Not started', color: 'var(--ns)' },
  og: { label: 'Ongoing', color: 'var(--og)' },
  pr: { label: 'Problematic', color: 'var(--pr)' },
  dn: { label: 'DT done', color: 'var(--done)' },
}

export const ROOTS = {
  onair: { label: 'On air', color: 'var(--air)', bucket: 'onair' },
  dtdone: { label: 'DT done', color: 'var(--done)', bucket: 'done' },
  pending: { label: 'Pending', color: 'var(--pending)', bucket: 'remaining' },
}

const STATE_BUCKET = { ns: 'not_started', og: 'ongoing', pr: 'problematic', dn: 'done' }

/** Panel filters the site list has no parameter for. A link that dropped
 * one would open a longer list than the panel counts, so there is none. */
const UNLISTABLE = new Set(['time_on_air', 'year_tested'])

/** The existing site list, filtered the way the panel is, or null when the
 * list cannot show the same selection (a filter it cannot take, or a past
 * year, whose cut the list does not make). */
export function siteListFor(root, filters, scope) {
  const pastYear = scope.year && scope.year !== 'all' && scope.currentYear && Number(scope.year) < scope.currentYear
  if (pastYear || filters.some(({ key }) => UNLISTABLE.has(key))) return null
  const opts = {
    bucket: ROOTS[root].bucket,
    provinceId: scope.provinceId ?? undefined,
    contractorId: scope.contractorId ?? undefined,
  }
  for (const { key, value } of filters) {
    if (key === 'state') opts.bucket = STATE_BUCKET[value]
    if (key === 'category') opts.category = value
    if (key === 'stage') opts.stage = value
    if (key === 'province') opts.provinceId = value
    if (key === 'contractor') opts.contractorId = value === '' ? 'none' : value
    if (key === 'dt_month') {
      const [year, month] = value.split('-').map(Number)
      Object.assign(opts, { bucket: 'delivered', year, month })
    }
  }
  return siteListLink(opts)
}

/** The drill filter for "DT done in this month", as the server keys it. */
export function doneInMonth(period) {
  return { key: 'dt_month', value: `${period.year}-${String(period.month).padStart(2, '0')}`, label: `Done in ${period.label}` }
}

/** Query params for the dashboard endpoints. */
export function scopeParams({ year, provinceId, contractorId }) {
  const p = { year }
  if (provinceId != null) p.province_id = provinceId
  if (contractorId != null) p.contractor_id = contractorId
  return p
}
