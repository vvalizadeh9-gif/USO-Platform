/**
 * Explorer's list (UEP-11a §B, redesigned in UEP-28 Part A): its words, its URL and its memory, kept apart
 * from the components so they can be tested on their own.
 *
 * The URL is the list's state: search, filters and sort live in it, so a view
 * can be shared and Back restores it. Rows, totals and day counts are the
 * server's (GET /explorer/sites); nothing here recounts anything.
 */

import { STAGE_KEYS, stageIcon, stageName } from './explorerModel'
import { inEnglish } from '../../lib/provinceNames'

export const PAGE_SIZE = 50

const COLUMNS = Object.freeze([
  { key: 'site', label: 'Site', width: 15 },
  { key: 'province', label: 'Province', width: 15 },
  { key: 'villages', label: 'Villages', width: 10 },
  { key: 'dt_contractor', label: 'Drive test contractor', width: 16 },
  { key: 'stage', label: 'Stage', width: 21 },
  { key: 'ssv', label: 'SSV letter', width: 17 },
])
const SORT_KEYS = new Set(COLUMNS.map((c) => c.key))

/** The columns in display order with widths that fill the row. A
 * contractor sees its own sites only, so it has no DT contractor column. */
export function columnsFor(isContractor) {
  const shown = COLUMNS.filter((c) => !(isContractor && c.key === 'dt_contractor'))
  const whole = shown.reduce((sum, c) => sum + c.width, 0)
  return shown.map((c) => ({ ...c, width: `${((c.width / whole) * 100).toFixed(2)}%` }))
}

/** Who has the SSV letter of a drive-tested site, the furthest one. */
export const SSV_PLACES = Object.freeze({ none: 'Not sent', ict_hq: 'With ICT HQ', ict: 'With ICT provinces', cra: 'With CRA regions' })

/** DT contractor's own choice: the sites without one. */
const NOT_ASSIGNED = 'none'
const same = (values = []) => values.map((v) => ({ value: v, label: v }))
const named = (values = []) => values.map((v) => ({ value: String(v.id), label: v.name }))

/** The filters: the URL parameter, the label, what "everything" is called, and
 * the choices (from GET /explorer/sites/filters, or fixed). */
const FILTER_FIELDS = Object.freeze([
  { key: 'stage', label: 'Stage', all: 'All stages', choices: () => STAGE_KEYS.map((k) => ({ value: k, label: stageName(k), icon: stageIcon(k) })) },
  { key: 'ssv', label: 'SSV letter', all: 'Any', choices: () => Object.entries(SSV_PLACES).map(([value, label]) => ({ value, label })) },
  { key: 'province', label: 'Province', all: 'All provinces', choices: (o) => named(inEnglish(o?.provinces)) },
  { key: 'type', label: 'Site type', all: 'All types', choices: (o) => (o?.types ?? []).map((t) => ({ value: t, label: typeLabel(t) })) },
  { key: 'tech', label: 'Technology', all: 'All technologies', choices: (o) => same(o?.technologies) },
  { key: 'dt_contractor', label: 'DT contractor', all: 'All contractors', choices: (o) => [...named(o?.dt_contractors), { value: NOT_ASSIGNED, label: 'Not assigned' }] },
])
export const filterFieldsFor = (isContractor) =>
  FILTER_FIELDS.filter((f) => !(isContractor && f.key === 'dt_contractor'))

/** What is chosen, in words. While the choices load, a filter has its own name. */
export function chosenFilters(filters, options, fields = FILTER_FIELDS) {
  const words = fields.filter((f) => filters[f.key])
    .map((f) => f.choices(options).find((c) => c.value === filters[f.key])?.label ?? f.label)
  return filters.late ? [...words, 'Late only'] : words
}

/** A stage the list does not know (an old link) is no filter. */
const isKnown = (key, value) => Boolean(value) && (key !== 'stage' || STAGE_KEYS.includes(value))

/** What the URL asks the list for. Unknown sorts fall back to the default. */
export function readListState(params) {
  const sort = SORT_KEYS.has(params.get('sort')) ? params.get('sort') : 'site'
  const filters = {}
  for (const { key } of FILTER_FIELDS) {
    const value = params.get(key)
    if (isKnown(key, value)) filters[key] = value
  }
  if (params.get('late') === 'true') filters.late = 'true'
  return { q: params.get('q') || '', filters, sort, dir: params.get('dir') === 'desc' ? 'desc' : 'asc' }
}

/** The state back as URL parameters, defaults left out so links stay short. */
export function listParams({ q, filters, sort, dir }) {
  const out = {}
  if (q) out.q = q
  for (const key of [...FILTER_FIELDS.map((f) => f.key), 'late']) if (filters[key]) out[key] = filters[key]
  if (sort !== 'site') out.sort = sort
  if (dir === 'desc') out.dir = 'desc'
  return out
}

/** The state as the list's own query string, without anything else in the URL. */
export function listSearch(state) {
  const query = new URLSearchParams(listParams(state)).toString()
  return query ? `?${query}` : ''
}

/** The request parameters for GET /explorer/sites and its export. */
export const apiParams = (state) => ({ ...listParams(state), sort: state.sort, dir: state.dir })

/** Clicking a header: that column ascending, or the other way round if it already is. */
export function nextSort(state, key) {
  if (state.sort === key) return { sort: key, dir: state.dir === 'asc' ? 'desc' : 'asc' }
  return { sort: key, dir: 'asc' }
}

export const isFiltered = (state) => Boolean(state.q) || Object.keys(state.filters).length > 0

/** "New Site" reads "New site"; the row colours only a new site. */
export function typeLabel(type) {
  if (!type) return null
  const lower = type.toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/**
 * `text` split around the first case-insensitive match of `term`, so the
 * match can be marked: [{ text, match }]. No term, no match: one plain part.
 */
export function splitMatch(text, term) {
  const value = text ?? ''
  const needle = (term || '').trim().toLowerCase()
  const at = needle ? value.toLowerCase().indexOf(needle) : -1
  if (at < 0) return [{ text: value, match: false }]
  return [
    { text: value.slice(0, at), match: false },
    { text: value.slice(at, at + needle.length), match: true },
    { text: value.slice(at + needle.length), match: false },
  ].filter((p) => p.text)
}

/** The title's count pill: "4,201 sites", or "97 of 4,201 sites" while a
 * search or filter is active (UEP-28 §A1). Null until there is a number. */
export function countText(total, all, filtered) {
  const n = (v) => v.toLocaleString('en-US')
  const whole = all ?? total
  if (whole == null) return null
  const noun = whole === 1 ? 'site' : 'sites'
  if (!filtered || total == null) return `${n(whole)} ${noun}`
  return `${n(total)} of ${n(whole)} ${noun}`
}

// --------------------------------------------------------------------------
// Coming back from a record page: the loaded pages and the scroll offset,
// kept for the view (the URL search) they belong to. One entry: the list the
// person just left, not a history of every list they have seen.
// --------------------------------------------------------------------------
// Kept briefly: long enough for a look at a record, not so long that a
// later visit opens on stale rows.
const KEEP_MS = 10 * 60 * 1000
let remembered = null

export function rememberList(search, snapshot, now = Date.now()) {
  remembered = { search, at: now, ...snapshot }
}

export function recallList(search, now = Date.now()) {
  if (!remembered || remembered.search !== search || now - remembered.at > KEEP_MS) return null
  return remembered
}

/** After a correction the kept rows are old: the next visit reads them again. */
export function staleList() { if (remembered) remembered = { ...remembered, at: 0 } }

/** The list as it was left, for the walk to the next site, whatever its age. */
export const keptList = () => remembered

/** Where the site page goes back to: the list as it was left. */
export function lastListSearch() {
  return remembered?.search || ''
}

export function forgetList() {
  remembered = null
}
