// Area ("Execution & Acceptance Overview"): the rules the tab draws by, kept
// out of the components so they can be tested on their own. The counts come
// from the server (`stages` on /kpi/area); for every stage
// approved + pending === eligible (the on-air villages). Nothing here invents
// a count: it only reads, sorts, filters, classifies and writes CSV.

import { BREAKDOWNS } from './model'

/** The four stages, left to right. Full is the only one drawn in green: it is
 * the approval itself (Cobalt keeps green for "approved"). */
export const STAGES = [
  { key: 'dt', label: 'Drive Test', short: 'DT', formula: 'DT Approved + DT Pending = Eligible' },
  { key: 'ict', label: 'ICT Acceptance', short: 'ICT', formula: 'ICT Approved + ICT Pending = Eligible' },
  { key: 'cra', label: 'CRA Acceptance', short: 'CRA', formula: 'CRA Approved + CRA Pending = Eligible' },
  { key: 'full', label: 'Full (ICT + CRA)', short: 'Full', formula: 'Full Approved + Full Pending = Eligible' },
]

/** A row whose Full % is this many points or more under its scope's Full %
 * lags; anything under the scope's Full % is on watch. */
export const LAG_POINTS = 10

export const STATUS = {
  ok: { label: 'On track', icon: 'checkmark--outline' },
  watch: { label: 'Watch', icon: 'time' },
  lag: { label: 'Lag', icon: 'warning--alt' },
}

export const SORTS = [
  { key: 'fullPending', label: 'Most Full pending' },
  { key: 'fullPct', label: 'Lowest Full %' },
  { key: 'dtPending', label: 'Most DT pending' },
  { key: 'alpha', label: 'Alphabetical' },
]

export const DEFAULT_SORT = 'fullPending'

/** Approved as a share of eligible, 0-100; null when nothing is eligible. */
export function stagePct(stages, key) {
  if (!stages?.eligible) return null
  return (100 * stages[key].approved) / stages.eligible
}

/** On track / Watch / Lag, from Full % against the scope's own Full %. */
export function statusOf(stages, reference) {
  const pct = stagePct(stages, 'full')
  if (pct == null || reference == null) return 'ok'
  if (pct <= reference - LAG_POINTS) return 'lag'
  if (pct < reference) return 'watch'
  return 'ok'
}

/** The stage before Full holding the most pending villages. */
export function bottleneckOf(stages) {
  return ['dt', 'ict', 'cra'].reduce(
    (most, key) => (stages[key].pending > stages[most].pending ? key : most), 'dt')
}

/** Whether a stage's pending count is drawn as an alert, and in which tone. */
export function alertOf(row, key) {
  if (row.status === 'ok') return null
  const loud = key === row.bottleneck || (key === 'full' && row.status === 'lag')
  return loud ? row.status : null
}

/** The rows with their status and bottleneck, against the scope's totals. */
export function decorate(rows, totals) {
  const reference = stagePct(totals, 'full')
  return rows
    .filter((row) => row.stages)
    .map((row) => ({
      ...row,
      status: statusOf(row.stages, reference),
      bottleneck: bottleneckOf(row.stages),
    }))
}

const SORTERS = {
  fullPending: (a, b) => b.stages.full.pending - a.stages.full.pending,
  fullPct: (a, b) => (stagePct(a.stages, 'full') ?? 101) - (stagePct(b.stages, 'full') ?? 101),
  dtPending: (a, b) => b.stages.dt.pending - a.stages.dt.pending,
  alpha: () => 0,
}

/** What the list shows: filtered by the quick filter and "Lagging only",
 * then sorted (ties by name). */
export function visibleRows(rows, { query = '', lagging = false, sort = DEFAULT_SORT } = {}) {
  const q = query.trim().toLocaleLowerCase()
  const by = SORTERS[sort] ?? SORTERS[DEFAULT_SORT]
  return rows
    .filter((r) => (!lagging || r.status !== 'ok') && (!q || r.name.toLocaleLowerCase().includes(q)))
    .sort((a, b) => by(a, b) || a.name.localeCompare(b.name))
}

// ----- CSV ----------------------------------------------------------------

const escapeCell = (value) => {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const pctText = (stages, key) => {
  const pct = stagePct(stages, key)
  return pct == null ? '' : pct.toFixed(1)
}

/** One CSV table: a header, then a line per row. */
export function toCsv(rows, breakdown) {
  const head = [
    BREAKDOWNS[breakdown]?.one ?? 'Entity', 'Eligible',
    ...STAGES.flatMap((s) => [`${s.short} approved`, `${s.short} pending`, `${s.short} %`]),
    'Status',
  ]
  const lines = rows.map((r) => [
    r.name, r.stages.eligible,
    ...STAGES.flatMap((s) => [r.stages[s.key].approved, r.stages[s.key].pending, pctText(r.stages, s.key)]),
    STATUS[r.status]?.label ?? '',
  ])
  return [head, ...lines].map((line) => line.map(escapeCell).join(',')).join('\n')
}

/** Every breakdown, one table after another, each under its own title. */
export function datasetCsv(tables) {
  return tables
    .map(({ breakdown, rows }) => `${BREAKDOWNS[breakdown].label}\n${toCsv(rows, breakdown)}`)
    .join('\n\n')
}

/** Download text as a UTF-8 CSV that Excel opens with Persian intact. */
export function csvBlob(text) {
  return new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' })
}

export function csvName(...parts) {
  const slug = parts.filter(Boolean).join('-').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  return `UEP-area-${slug || 'export'}.csv`
}
