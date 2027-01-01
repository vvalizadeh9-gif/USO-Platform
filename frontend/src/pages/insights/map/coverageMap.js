// Insights › Map (UEP-77): the arithmetic and the words of the page. Every
// figure comes from one `/gaps/map` answer, joined to the committed map asset
// (`iranMap.json`, built by `scripts/build-iran-map.py`) by the province's
// Persian name, exactly as the `provinces` table stores it, or by the name of
// the CRA region. The shares have the bases of the Status page: on air of all
// sites, drive test of on air sites, approvals of drive-tested villages.

/** Four colours, pale to dark. A share is cut between the lowest and the
 * highest place, so the map shows the difference that there is. */
export const BANDS = 4
const ROUND = 5
/** From the lowest place down to the next 5%, at most 70%, and at least 30 points wide. */
function scaleOf(shares) {
  if (!shares.length) return { low: 70, high: 100 }
  const low = Math.min(70, Math.floor(Math.min(...shares) / ROUND) * ROUND)
  return { low, high: Math.max(low + 30, Math.ceil(Math.max(...shares) / ROUND) * ROUND) }
}

/** The five layers: what is counted (`unit`), of what (`of`), and the shape
 * it is drawn by. CRA works by region, everybody else by province. */
export const LAYERS = Object.freeze([
  { key: 'onair', tab: 'On air', name: 'On air', pending: 'On air pending', shape: 'province', unit: 'sites', of: 'all sites', tone: 'air' },
  { key: 'dt', tab: 'Drive test', name: 'Drive-tested', pending: 'Drive test pending', shape: 'province', unit: 'sites', of: 'on air sites', tone: 'done' },
  { key: 'ict', tab: 'ICT', name: 'ICT approved', pending: 'ICT pending', shape: 'province', unit: 'villages', of: 'drive-tested villages', tone: 'done' },
  { key: 'cra', tab: 'CRA', name: 'CRA approved', pending: 'CRA pending', shape: 'region', unit: 'villages', of: 'drive-tested villages', tone: 'done' },
  { key: 'both', tab: 'Accepted', name: 'Accepted', pending: 'Not accepted yet', shape: 'province', unit: 'villages', of: 'drive-tested villages', tone: 'done' },
])
/** A contractor has no On air: its sites count from their assignment. */
const OWN_LAYERS = Object.freeze(LAYERS.filter((l) => l.key !== 'onair').map((l) => (l.key === 'dt' ? { ...l, of: 'assigned sites' } : l)))
export const layersFor = (isContractor) => (isContractor ? OWN_LAYERS : LAYERS)
export const layerOf = (key, isContractor = false) => {
  const layers = layersFor(isContractor)
  return layers.find((l) => l.key === key) ?? layers.find((l) => l.key === 'dt')
}
/** The switch of the page: one word per layer. */
export const layerWords = (layers) => layers.map(({ key, tab }) => ({ value: key, label: tab }))

export const SHAPE_WORDS = Object.freeze({
  province: { one: 'province', many: 'provinces', title: 'Provinces' },
  region: { one: 'CRA region', many: 'CRA regions', title: 'CRA regions' },
})

/** The page's two switches. In the address they are one word (`?measure=`). */
export const STATES = Object.freeze([{ value: 'done', label: 'Done' }, { value: 'pending', label: 'Pending' }])
export const FORMS = Object.freeze([{ value: 'pct', label: '%' }, { value: 'qty', label: 'Qty' }])
export const DEFAULT_MEASURE = 'done_pct'

/** @returns {{ state: 'done' | 'pending', form: 'pct' | 'qty' }} */
export function measureOf(text) {
  const [state, form] = String(text ?? '').split('_')
  const known = STATES.some((s) => s.value === state) && FORMS.some((f) => f.value === form)
  return known ? { state, form } : { state: 'done', form: 'pct' }
}

/** What the layer shows in this state: "ICT approved" or "ICT pending". */
export const titleOf = (layer, state) => (state === 'pending' ? layer.pending : layer.name)
export const baseLine = (layer, form) => (form === 'pct' ? `Share of ${layer.of}` : `Number of ${layer.unit}`)
/** The colour family of the map, the list and the PDF. */
export const toneOf = (layer, state) => (state === 'pending' ? 'pending' : layer.tone)

const share = (part, whole) => (whole ? (part * 100) / whole : null)

/** "70%". A share that cannot be worked out is a dash. */
export const fmtShare = (value) => (value == null ? '–' : `${Math.round(value)}%`)
export const fmtNumber = (n) => Number(n ?? 0).toLocaleString('en-US')
/** The pending share as the reader sees it: with the done share it is 100. */
const pendingShare = (done) => (done == null ? null : 100 - Math.round(done))

/** One step of one row: done and pending of a base, in the step's own unit. */
export function figuresOf(row, key) {
  const { reached = 0, stopped = 0, low_sample: few = false } = row?.[key] ?? {}
  const done = reached - stopped
  const rate = share(done, reached)
  return { done, pending: stopped, of: reached, rate, pendingRate: pendingShare(rate), few: few || !reached }
}

/** The sites and villages that are at one step, for the steps card and the files. */
export function sizeOf(row, key) {
  if (key === 'total') return row?.detail?.delivery.assigned ?? { sites: 0, villages: 0 }
  const { sites, villages } = row?.[key] ?? {}
  return { sites: sites?.approved ?? 0, villages: villages?.approved ?? 0 }
}

/** What each layer has pending, as the details panel names it. The drive test
 * layer counts on-air sites only, also for a contractor. */
const PENDING = Object.freeze({
  onair: [{ key: 'col', value: 'on_air_pending' }],
  dt: [{ key: 'col', value: 'dt' }, { key: 'onair', value: 'yes' }],
  ict: [{ key: 'col', value: 'ict' }],
  cra: [{ key: 'col', value: 'cra' }],
  both: [{ key: 'col', value: 'both_pending' }],
})

/** The panel's filters for one layer and place. A CRA region is asked for by
 * its provinces, which every account may filter by. */
export function pendingSelection(layer, place) {
  const provinces = !place ? [] : layer.shape === 'region' ? place.row.provinces : [place.id]
  return [...PENDING[layer.key], ...provinces.map((value) => ({ key: 'province', value }))]
}

const bandOf = (n, low, high) => Math.min(BANDS - 1, Math.floor(((n - low) / Math.max(1, high - low)) * BANDS))

/** Rows nobody can place on the map: a site with no province in CPM, or a
 * province with no CRA region. */
const NOT_PLACED = { unknown_province: 'No province', unmapped: 'No CRA region' }
const isPlaced = (row, shape) => (shape === 'region' ? !(row.attribution in NOT_PLACED) : Boolean(row.key))

const sourceRows = (data, shape) => (shape === 'region' ? data.regions : data.provinces) ?? []

/**
 * Every shape of the layer with its figures, the value the page shows for it
 * and its colour (`band`, 0 to 3; null when it is hatched).
 * @returns {{ rows: object[], scale: { low: number, high: number } }}
 */
export function rowsFor(data, layer, { state, form }) {
  const rows = sourceRows(data, layer.shape).filter((row) => isPlaced(row, layer.shape)).map((row) => {
    const figures = figuresOf(row, layer.key)
    const count = figures[state]
    const rate = state === 'pending' ? figures.pendingRate : figures.rate
    const { rank, of } = row[layer.key] ?? {}
    return {
      id: layer.shape === 'region' ? row.name : row.key,
      name: row.name, row, figures, count, rate,
      value: form === 'pct' ? rate : count,
      // The server ranks lowest first; the page counts from the best.
      rank: rank == null || figures.few ? null : of - rank + 1, outOf: of,
    }
  })
  const known = (r) => form === 'qty' || !r.figures.few
  const scale = form === 'qty' ? { low: 0, high: Math.max(1, ...rows.map((r) => r.count)) } : scaleOf(rows.filter(known).map((r) => r.value))
  for (const r of rows) r.band = known(r) ? bandOf(r.value, scale.low, scale.high) : null
  return { rows, scale }
}

/** What is counted but has no shape, one line each, so the list adds up. */
export function unplacedRows(data, layer, { state }) {
  return sourceRows(data, layer.shape)
    .filter((row) => !isPlaced(row, layer.shape) && sizeOf(row, 'total').villages > 0)
    .map((row) => {
      const figures = figuresOf(row, layer.key)
      return {
        id: `unplaced:${row.attribution ?? 'unknown_province'}`, name: NOT_PLACED[row.attribution] ?? NOT_PLACED.unknown_province,
        figures, count: figures[state], rate: state === 'pending' ? figures.pendingRate : figures.rate,
      }
    })
}

/** The names of the four colours, lowest first. */
export function bandNames(form, { low, high }) {
  const from = (i) => low + ((high - low) * i) / BANDS
  return Array.from({ length: BANDS }, (_, i) => {
    if (form === 'pct') return `${Math.round(from(i))} to ${Math.round(from(i + 1))}%`
    const [first, last] = [Math.ceil(from(i)), i === BANDS - 1 ? high : Math.ceil(from(i + 1)) - 1]
    return last > first ? `${fmtNumber(first)} to ${fmtNumber(last)}` : fmtNumber(first)
  })
}

export const fmtValue = (row, form) => (form === 'pct' ? fmtShare(row.value) : fmtNumber(row.value))

/** The list opens on what needs attention: the least done or the most pending
 * by share, the largest by number. */
export const firstSort = ({ state, form }) => (form === 'qty' ? { key: 'count', dir: -1 } : { key: 'rate', dir: state === 'pending' ? -1 : 1 })

/** A header pressed again turns round; a new one opens names up, numbers down. */
export const nextSort = (sort, key) => (sort.key === key ? { key, dir: -sort.dir } : { key, dir: key === 'name' ? 1 : -1 })

/** Sorted by a header; too few to compare always last. */
export function sortRows(rows, { key, dir }) {
  const by = key === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => (a[key] ?? 0) - (b[key] ?? 0)
  return [...rows].sort((a, b) => a.figures.few - b.figures.few || dir * by(a, b) || a.name.localeCompare(b.name))
}

/** Red: less done, or more pending, than the whole. Compared as they are read. */
export function isBehind(rate, national, state = 'done') {
  if (rate == null || national == null) return false
  const gap = Math.round(rate) - Math.round(national)
  return state === 'pending' ? gap > 0 : gap < 0
}

/** Names that do not fit their shape. The tooltip and the card keep the full name. */
const SHORT = Object.freeze({
  'West Azerbaijan': 'W. Azerbaijan',
  'East Azerbaijan': 'E. Azerbaijan',
  'Sistan & Baluchestan': 'Sistan & B.',
  'Kohgiluyeh & Boyer-Ahmad': 'Kohgiluyeh',
  'Chaharmahal & Bakhtiari': 'Chaharmahal',
  'North Khorasan': 'N. Khorasan',
  'South Khorasan': 'S. Khorasan',
  'Razavi Khorasan': 'Razavi Kh.',
})
export const shortName = (name) => SHORT[name] ?? name

/** The dark tooltip of one place. */
export function tipOf(name, figures) {
  const line = (n, rate) => `${fmtNumber(n)} · ${fmtShare(rate)}`
  return {
    title: name,
    rows: [
      { label: 'Done', value: line(figures.done, figures.rate) },
      { label: 'Pending', value: line(figures.pending, figures.pendingRate) },
      ...(figures.few ? [{ label: 'Too few to compare' }] : []),
    ],
  }
}

/** What a screen reader hears for one place. */
export const spokenOf = (row, layer) => `${row.name}: ${fmtShare(row.figures.rate)} ${layer.name.toLowerCase()}, ${fmtNumber(row.figures.done)} of ${fmtNumber(row.figures.of)} ${layer.unit}${row.figures.few ? ', too few to compare' : ''}`

/** The next shape in the direction of an arrow key: near, and more ahead than aside. */
export function neighbour(shapes, ids, from, key) {
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]
  if (!way) return null
  const [dx, dy] = way
  const [x, y] = shapes[from].label
  let best = null
  for (const id of ids) {
    const [a, b] = shapes[id].label
    const ahead = (a - x) * dx + (b - y) * dy
    const aside = Math.abs((a - x) * dy) + Math.abs((b - y) * dx)
    const cost = ahead + aside * 2
    if (ahead > 8 && (!best || cost < best.cost)) best = { id, cost }
  }
  return best?.id ?? null
}

/** Provinces whose live mapping region differs from the region the map asset
 * was drawn with: the figures follow the move, the border does not. */
export function regionDrift(provinces, asset) {
  return provinces
    .filter((row) => row.key && asset.provinces[row.key] && row.region)
    .filter((row) => asset.provinces[row.key].region !== row.region)
    .map((row) => ({ name: row.name, now: row.region }))
}

/** "UEP-Map-ICT-pending-Fars-2026-12-22.pdf": letters, numbers and dashes. */
export function fileName(parts, extension, today = new Date()) {
  const words = parts.filter(Boolean).map((p) => p.replace(/&/g, 'and').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, ''))
  return `UEP-Map-${[...words, today.toLocaleDateString('en-CA')].join('-')}.${extension}`
}
