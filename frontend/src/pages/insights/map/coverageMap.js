// Insights › Map (UEP-48): the arithmetic and wording the map does in the
// browser. Everything comes from one `/gaps/map` response and the committed
// map asset (`iranMap.json`, built by `scripts/build-iran-map.py`), joined on
// the province's Persian name, exactly as the `provinces` table stores it.
// The rules are unchanged from UEP-13: ICT by province over drive-tested
// villages, CRA by CRA region over ICT-approved villages, six fixed bands,
// hatch for a low sample. Only the look changed.

/**
 * The six approval bands, low to high. Fixed, not fitted to the data, so a
 * colour means the same rate on both maps and from one month to the next.
 *
 * A teal ramp (light = low, dark = high), the colour Insights uses for done:
 * no red and no green, because red means late and green means approved. The
 * fills and their label inks live in styles/insights.css (--f0…--f5 and
 * --f-ink-0…5, per theme); coverageMapBands.test.js checks every pair
 * reaches 4.5:1.
 */
export const BANDS = [
  { below: 25, label: '< 25%' },
  { below: 40, label: '25–40%' },
  { below: 55, label: '40–55%' },
  { below: 70, label: '55–70%' },
  { below: 85, label: '70–85%' },
  { below: Infinity, label: '85%+' },
]

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * The approval rate on one stretch: the share of what reached it that got
 * past it, worked from the two counts so it is exact.
 */
export function approvalRate(figures) {
  if (!figures || !figures.reached) return null
  return ((figures.reached - figures.stopped) * 100) / figures.reached
}

/** The band index (0–5) of a stretch's figures, or null when not compared
 * (nothing reached, or a low sample): drawn as the hatch. */
export function bandIndex(figures) {
  const rate = approvalRate(figures)
  if (rate == null || figures.low_sample) return null
  return BANDS.findIndex((band) => rate < band.below)
}

/** The band index of any rate (the panel's rings). */
export function bandOfRate(rate) {
  return rate == null ? null : BANDS.findIndex((band) => rate < band.below)
}

/** "70%" on the map. */
export function wholePct(rate) {
  return rate == null ? '—' : `${Math.round(rate)}%`
}

/** "70.4%" in the panel. */
export function onePct(rate) {
  return rate == null ? '—' : `${rate.toFixed(1)}%`
}

/** Names that do not fit a shape, shortened for its label (the panel and the
 * tooltip keep the full name). */
export const SHORT = {
  'West Azerbaijan': 'W. Azerbaijan',
  'East Azerbaijan': 'E. Azerbaijan',
  'Sistan & Baluchestan': 'Sistan & B.',
  'Kohgiluyeh & Boyer-Ahmad': 'Kohgiluyeh',
  'Chaharmahal & Bakhtiari': 'Chaharmahal',
  'North Khorasan': 'N. Khorasan',
  'South Khorasan': 'S. Khorasan',
  'Razavi Khorasan': 'Razavi Kh.',
}
export const shortName = (name) => SHORT[name] ?? name

/** Keep a centred label inside the map (a border province would otherwise
 * have its name cut at the edge). The half-width is estimated from the
 * name's length at the label's font size. */
export function labelX(x, name, small, width) {
  const half = (name.length * (small ? 6.9 : 9.4)) / 2 + 4
  return Math.min(Math.max(x, half), width - half)
}

/** The two maps, one at a time (the page header's tabs). */
export const MAPS = [
  { key: 'ict', label: 'ICT by province', authority: 'ICT', shape: 'province', noun: 'province', many: 'provinces' },
  { key: 'cra', label: 'CRA by region', authority: 'CRA', shape: 'region', noun: 'CRA region', many: 'CRA regions' },
]
export const mapOf = (key) => MAPS.find((m) => m.key === key) ?? MAPS[0]

/** The export key behind each panel village count. */
export const PANEL_GAPS = {
  ict: { approved: 'ict_approved', pending: 'pending_ict' },
  cra: { approved: 'cra_approved', pending: 'pending_cra' },
}

/** One row per shape for the chosen map: name, figures, rate and band. */
export function rowsFor(data, map) {
  const list = map === 'ict' ? (data?.provinces ?? []).filter((r) => r.key) : data?.regions ?? []
  return list.map((row) => {
    const figures = row[map]
    return {
      id: map === 'ict' ? row.key : row.name,
      name: row.name,
      row,
      figures,
      rate: figures?.approval_rate ?? approvalRate(figures),
      band: bandIndex(figures),
      rank: figures?.rank ?? null,
      of: figures?.of ?? null,
    }
  })
}

/** Compared shapes lowest first (the server's rank), then the rest by name. */
export function ranked(rows) {
  const compared = rows.filter((r) => r.rank != null).sort((a, b) => a.rank - b.rank)
  const rest = rows.filter((r) => r.rank == null).sort((a, b) => a.name.localeCompare(b.name))
  return [...compared, ...rest]
}

/** How many compared shapes fall in each band (the legend). */
export function bandCounts(rows) {
  const counts = BANDS.map(() => 0)
  rows.forEach((r) => {
    if (r.band != null) counts[r.band] += 1
  })
  return counts
}

/** The card title states the finding: "ICT: 64% approved nationally; North
 * Khorasan lowest at 41%". */
export function finding(map, national, rows) {
  const authority = mapOf(map).authority
  const lowest = ranked(rows).find((r) => r.rank != null)
  const head = national == null ? `${authority}: nothing approved yet` : `${authority}: ${wholePct(national)} approved nationally`
  return lowest ? `${head}; ${lowest.name} lowest at ${wholePct(lowest.rate)}` : head
}

/** The picked shape's neighbours in the ranking: ‹ is one lower, › one
 * higher. Null at either end, or for a shape that is not compared. */
export function stepFrom(rows, id, direction) {
  const order = ranked(rows).filter((r) => r.rank != null)
  const at = order.findIndex((r) => r.id === id)
  if (at < 0) return null
  return order[at + direction]?.id ?? null
}

/** "#21 of 29, lowest first", or "not compared". */
export function rankText(entry) {
  return entry.rank == null ? 'not compared' : `#${entry.rank} of ${entry.of}, lowest first`
}

/** The tooltip's lines: name and rate, then villages and sites. */
export function tipLines(name, figures, authority) {
  if (!figures) return [`${name} — outside your scope`]
  const approved = figures.reached - figures.stopped
  const sites = figures.sites ?? { approved: 0, reached: 0 }
  const n = (v) => Number(v ?? 0).toLocaleString('en-US')
  return [
    `${name} · ${figures.low_sample ? 'not compared' : `${wholePct(approvalRate(figures))} ${authority} approved`}`,
    `${n(approved)} of ${n(figures.reached)} villages`,
    `${n(sites.approved)} of ${n(sites.reached)} sites`,
  ]
}

/** The journey, in villages (and sites): Assigned to CRA approved. */
export function journey(detail) {
  if (!detail) return []
  return [
    { key: 'assigned', label: 'Assigned', tone: 'mute', ...detail.delivery.assigned },
    { key: 'on_air', label: 'On air', tone: 'air', ...detail.delivery.on_air },
    { key: 'dt', label: 'Drive test done', tone: 'done', ...detail.delivery.dt },
    { key: 'ict', label: 'ICT approved', tone: 'f3', ...detail.ict.approved },
    { key: 'cra', label: 'CRA approved', tone: 'f4', ...detail.cra.approved },
  ]
}

/** Provinces whose live mapping region differs from the region the map asset
 * was drawn with: the figures follow the move, the border does not. */
export function regionDrift(provinces, asset) {
  return provinces
    .filter((row) => row.key && asset.provinces[row.key] && row.region)
    .filter((row) => asset.provinces[row.key].region !== row.region)
    .map((row) => ({ name: row.name, now: row.region, drawn: asset.provinces[row.key].region }))
}
