/** What one CPM file changed against the CPM file before it, in words and rows.
 * No React here. */

/** The village types of CPM, in English; the file's own word stays beside it. */
const VILLAGE_TYPES = {
  'هدف': 'Target',
  'هدف (Verbally)': 'Target, verbal',
  'هدف (Removed Verbally)': 'Target, removed',
  'اقماری': 'Satellite',
  'اقماری جهت بررسی پوشش': 'Satellite, to check',
  'اقماری (Removed Verbally)': 'Satellite, removed',
}
const NO_SITE_ID = 'No Site ID'

export const typeName = (type) => (type === NO_SITE_ID ? 'No site ID yet' : VILLAGE_TYPES[type] ?? type ?? 'Blank')
export const cpmWord = (type) => (VILLAGE_TYPES[type] ? type : null)

/** The name of every value that is compared. */
export const FIELDS = {
  stage: 'Stage', on_air: 'On air date', technology: 'Technology', power: 'Power', site_contractor: 'Site contractor',
  plan: 'Monthly plan', project: 'Project', equipment: 'Equipment', referral: 'Referral letter', province: 'Province',
  ict: 'ICT result', ict_letter: 'ICT letter', cra: 'CRA result', cra_letter: 'CRA letter', households: 'Households', population: 'Population',
}

/** What the page counts, and where a comparison holds it. */
export const ENTITIES = [{ value: 'site', label: 'Sites', rows: 'sites' }, { value: 'village', label: 'Villages', rows: 'villages' }]
const KIND_NAMES = { added: 'Added', removed: 'Removed', type: 'Type', moved: 'Moved' }

export const changeName = ({ kind, field }) => KIND_NAMES[kind] ?? FIELDS[field]

/** The number that was chosen, in words: "Added, New Site"; empty when none was. */
export const filterName = ({ kind, type, field }) => [KIND_NAMES[kind], type && typeName(type), FIELDS[field]].filter(Boolean).join(', ')

/** What became of a change in UEP. */
export const STATES = {
  taken: 'In UEP',
  waiting: 'Waits for an answer',
  refused: 'PM kept the old value',
  kept: 'UEP keeps its own value',
  stays: 'Still in UEP, not in the CPM',
  outside: 'Not used in UEP',
  later: 'Comes with the next CPM file',
  asked_again: 'Asked again with a newer file',
  unanswered: 'Not answered before the erase',
}

const sumOf = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0)
export function totalRow(rows) {
  const keys = ['before', 'added', 'removed', 'moved_in', 'moved_out', 'now']
  return Object.fromEntries(keys.map((key) => [key, sumOf(rows, key)]))
}

export const said = (n) => n.toLocaleString('en-US')
export const signed = (n, sign) => (n ? `${sign}${said(n)}` : '')

const placeKey = (c) => [c.site_code, c.site_type, c.village_code].join('|')

/** One row for a site or a village, with everything that changed on it. */
export function groupPlaces(changes) {
  const places = new Map()
  for (const change of changes) {
    const key = placeKey(change)
    if (!places.has(key)) places.set(key, { key, place: change, changes: [] })
    places.get(key).changes.push(change)
  }
  return [...places.values()]
}

/** The places in the order of one value, `read(place)`; `dir` is 1 or -1. */
export const sortPlaces = (places, read, dir) => [...places].sort((a, b) => dir * read(a.place).localeCompare(read(b.place), undefined, { numeric: true }))

const inType = (change, type) => (change.kind === 'type' ? [change.old, change.new] : [change.type]).includes(type)
const wordsOf = (c) => [c.site_code, c.village_code, c.village_name, typeName(c.type)].filter(Boolean).join(' ').toLowerCase()

/** `filter`: `{ entity, kind, type, field, find }`; an empty one lets all through. */
export function filterChanges(changes, { entity, kind = 'all', type, field, find }) {
  const words = (find ?? '').trim().toLowerCase()
  return changes.filter((c) => c.entity === entity
    && (kind === 'all' || c.kind === kind)
    && (!type || inType(c, type))
    && (!field || c.field === field)
    && (!words || wordsOf(c).includes(words)))
}

/** The old and the new value of one change, as the page shows them. */
export function valuesOf(change) {
  if (change.kind === 'type') return [typeName(change.old), typeName(change.new)]
  return [change.old || 'Empty', change.new || 'Empty']
}
