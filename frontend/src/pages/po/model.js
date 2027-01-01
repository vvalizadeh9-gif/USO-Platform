/** The figures of the PO calculation page. Money is a whole number of rial. */
import iranMap from '../insights/map/iranMap.json'

const MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand']
const PER_YEAR = 100
const PERCENT = 100

export const CATEGORIES = ['A', 'B', 'C']
export const SCOPES = { SA: 'Site acquisition', F: 'Foundation', CWC: 'Tower and CW completion', TI: 'Telecom installation' }

/** The POs of the price book. `of` is the contractor that SMART keeps for it. */
export const TYPES = [
  { key: 'classic', group: 'Classic', name: 'Classic', hint: 'Whole new site', of: 'main' },
  { key: 'star_sa', group: 'Classic star', name: 'Classic star −SA', hint: 'New site minus SA', of: 'main' },
  { key: 'star_ti', group: 'Classic star', name: 'Classic star −TI', hint: 'New site minus TI', of: 'main' },
  { key: 'sa', group: 'Domain', name: 'SA', hint: 'Site acquisition', of: 'sa' },
  { key: 'cw', group: 'Domain', name: 'CW', hint: 'Foundation and tower', of: 'foundation' },
  { key: 'ti', group: 'Domain', name: 'TI', hint: 'Installation', of: 'ti' },
  { key: 'foundation', group: 'Domain', name: 'Foundation', hint: 'First half of CW', of: 'foundation' },
  { key: 'completion', group: 'Domain', name: 'CW completion', hint: 'Tower erection', of: 'completion' },
]
export const GROUPS = ['Classic', 'Classic star', 'Domain']
export const typeOf = (key) => TYPES.find((t) => t.key === key)

export const monthName = (month) => `${MONTHS[(month % PER_YEAR) - 1]} ${Math.floor(month / PER_YEAR)}`
export const rialText = (rial) => Math.round(rial).toLocaleString('en-US')
export const percentText = (share) => `${Math.round(share * PERCENT)}%`
export const dayText = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export const towerHeight = (tower) => Number(tower.match(/\d+/)[0])
export const towerKind = (tower) => tower.match(/^\D+/)?.[0] ?? 'WCS'
export const towerName = (tower) => `${towerKind(tower)} ${towerHeight(tower)} m`

/* -- names as people write them ------------------------------------------- */

// SMART, IFS and the PMO spell a province in many ways. The first match wins.
const SPELLINGS = [
  [/sist|balou?ch/, 'Sistan & Baluchestan'], [/hormoz/, 'Hormozgan'], [/kermansh/, 'Kermanshah'], [/kerman/, 'Kerman'], [/koh?[gk]|boyer/, 'Kohgiluyeh & Boyer-Ahmad'],
  [/bush/, 'Bushehr'], [/ard[ae]b/, 'Ardabil'], [/az[ae]r.*(east|shar)|(east|shar).*az[ae]r/, 'East Azerbaijan'], [/az[ae]r.*(west|ghar)|(west|ghar).*az[ae]r/, 'West Azerbaijan'],
  [/bakht|ch[ae]har/, 'Chaharmahal & Bakhtiari'], [/[ei]sfahan/, 'Isfahan'], [/markaz/, 'Markazi'], [/^(qom|ghom)/, 'Qom'], [/yazd/, 'Yazd'], [/alborz/, 'Alborz'],
  [/mazand/, 'Mazandaran'], [/semnan/, 'Semnan'], [/tehran/, 'Tehran'], [/golest/, 'Golestan'], [/khor.*(shom|nor)|nor.*khor/, 'North Khorasan'], [/razavi/, 'Razavi Khorasan'],
  [/khor.*(jon|sou)|sou.*khor/, 'South Khorasan'], [/gu?ilan/, 'Gilan'], [/(q|gh)azvin/, 'Qazvin'], [/zanjan/, 'Zanjan'], [/^fars/, 'Fars'], [/ilam/, 'Ilam'],
  [/kh?[ou]+z/, 'Khuzestan'], [/lor[ei]s/, 'Lorestan'], [/ham[ae]dan/, 'Hamadan'], [/k[uo]u?rd/, 'Kurdistan'],
]
export const PROVINCES = Object.values(iranMap.provinces).map((p) => p.en).sort()
const plain = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const provinceOf = (text) => SPELLINGS.find(([like]) => like.test(plain(text)))?.[1] ?? null

const TYPE_WORDS = [
  [/(star|\*).*ti\b|no ti|without ti|minus ti|[-–−]\s*ti\b/i, 'star_ti'], [/star|\*/i, 'star_sa'], [/classic|new site/i, 'classic'],
  [/completion|erection/i, 'completion'], [/foundation/i, 'foundation'], [/\bcw\b/i, 'cw'], [/\bsa\b|acquisition/i, 'sa'], [/\bti\b|installation/i, 'ti'],
]
export const typeFrom = (text) => TYPE_WORDS.find(([like]) => like.test(text))?.[1] ?? null

/** WCS 48, GF-SS3-48, 48 m and 48-WCS are all tower 48. */
export function towerFrom(text, towers) {
  const height = text.match(/\b(30|36|42|48|54|60)\b|(?:NB|NBD|WCS)(\d\d)/i)
  if (!height) return null
  const meters = height[1] ?? height[2], kind = text.match(/NBD|NB/i)?.[0].toUpperCase() ?? ''
  return [`${kind}${meters}`, meters, `NBD${meters}`].find((t) => t in towers) ?? null
}

/** The names of contractors, and the short codes of SMART. */
export function contractorFrom(text, { contractors, codes }) {
  const wanted = plain(text)
  if (!wanted) return null
  return Object.keys(contractors).find((name) => plain(name) === wanted) ?? Object.entries(codes).find(([code]) => plain(code) === wanted)?.[1] ?? null
}

/* -- the price book --------------------------------------------------------- */

/** The page's data with every province under one name. */
export function prepare(data) {
  const provinces = {}
  for (const [name, rule] of Object.entries(data.provinces)) provinces[provinceOf(name)] ??= rule
  return { ...data, provinces }
}

/** Every part of one site price. Null where the book has no number. */
export function priceOf({ type, tower, category, province, bonus }, data) {
  const rule = data.provinces[province] ?? { factor: 1, forced: null }
  const used = rule.forced ?? category, whole = data.towers[tower]?.[used]
  if (whole == null) return null
  const of = (share) => Math.round(whole * rule.factor * share * (bonus ? 1 + data.bonus : 1))
  const { share, scopes } = data.types[type]
  return { category: used, amount: of(share), parts: Object.fromEntries(scopes.map((s) => [s, of(data.shares[s])])) }
}

/* -- the request -------------------------------------------------------------- */

let made = 0
/** One line of the request. What is empty is taken from SMART. */
export function newRow(given, data) {
  const site = data.sites[given.site], type = given.type ?? (site ? { Classic: 'classic', 'Classic*': 'star_sa' }[site.flow] : null) ?? null
  return {
    id: ++made, site: given.site, type,
    province: given.province ?? provinceOf(site?.province) ?? null,
    tower: given.tower ?? (site?.tower in data.towers ? site.tower : null),
    contractor: given.contractor ?? (type && site?.contractors[typeOf(type).of]) ?? '',
  }
}

/** The price of every line, and what stops it. */
export function pricedRows(rows, data, contractors) {
  const taken = new Map()
  return rows.map((row) => {
    const rule = data.provinces[row.province], term = contractors[row.contractor]
    const category = rule?.forced ?? term?.category ?? null
    const scopes = row.type ? data.types[row.type].scopes : []
    const twice = scopes.some((s) => taken.has(`${row.site} ${s}`))
    scopes.forEach((s) => taken.set(`${row.site} ${s}`, row.id))
    const missing = [!row.type && 'PO type', !row.province && 'province', !row.tower && 'tower', !row.contractor ? 'contractor' : !category && 'category', twice && 'twice'].filter(Boolean)
    const price = missing.length ? null : priceOf({ ...row, category, bonus: Boolean(term?.bonus) }, data)
    return { ...row, category, forced: Boolean(rule?.forced), bonus: Boolean(term?.bonus), missing, twice, amount: price?.amount ?? null }
  })
}

export const sumOf = (rows) => rows.reduce((sum, r) => sum + (r.amount ?? 0), 0)

const SITE = /\b[A-Z]{1,2}\d{4}(?:[_-][A-Z0-9]{2,3})?(?![A-Z0-9])/g
/** E1001_CU is a site of its own only when SMART has it under that name. */
const sitesIn = (line, known) => [...new Set((line.toUpperCase().match(SITE) ?? []).map((id) => (id in known ? id : id.split(/[_-]/)[0])))]
/**
 * Any pasted table or list of site IDs. Columns may come in any order, because
 * every cell says what it is. A heading with "Contractor" makes that column count
 * as written, so a name that UEP does not know is shown and not dropped.
 */
export function rowsFrom(text, data) {
  const found = []
  let named = -1
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/\t|;|,/).map((c) => c.trim())
    const sites = sitesIn(line, data.sites)
    if (sites.length !== 1) {
      if (!sites.length) named = Math.max(named, cells.findIndex((c) => /contractor|supplier|vendor/i.test(c)))
      found.push(...sites.map((site) => ({ site })))
      continue
    }
    const row = { site: sites[0] }
    cells.forEach((cell, at) => {
      // A bare number in front is the number of the row, not a tower.
      if (!cell || cell.toUpperCase() === row.site || (at === 0 && /^\d+$/.test(cell))) return
      const contractor = contractorFrom(cell, data) ?? (at === named ? cell : null)
      if (contractor) { row.contractor ??= contractor; return }
      const tower = towerFrom(cell, data.towers), type = tower ? null : typeFrom(cell), province = tower || type ? null : provinceOf(cell)
      if (tower) row.tower ??= tower
      else if (type) row.type ??= type
      else if (province) row.province ??= province
    })
    found.push(row)
  }
  return found
}

/** Names and categories, one contractor on a line: "Alfa Co, A". */
export function termsFrom(text, data) {
  const found = {}
  for (const line of text.split(/\r?\n/)) {
    const [, name, category] = line.trim().match(/^(.+?)[\s,;:]+(?:cat(?:egory)?[\s.-]*)?([ABC])$/i) ?? []
    if (name) found[contractorFrom(name, data) ?? name.replace(/[\s,;:]+$/, '')] = category.toUpperCase()
  }
  return found
}

/* -- the check against IFS ------------------------------------------------------ */

/** Each line with the IFS orders for the same work. None means it is free to issue. */
export function checked(rows, data) {
  return rows.map((row) => {
    const { scopes } = data.types[row.type]
    const orders = (data.orders[row.site] ?? []).filter((o) => o.scopes.some((s) => scopes.includes(s)))
    const left = scopes.filter((s) => !orders.some((o) => o.scopes.includes(s)))
    // Only a part is ordered: the PO type that pays exactly the rest, if there is one.
    const rest = orders.length && left.length ? TYPES.find((t) => String(data.types[t.key].scopes) === String(left))?.key ?? null : null
    return { ...row, orders, rest }
  })
}

const towerText = (tower) => (/^\d+$/.test(tower) ? `GF-SS3-${tower}` : `GF-${tower.slice(0, -2)}-${tower.slice(-2)}`)

/** The six IFS lines of a PO. The last one takes the rounding. */
export function linesOf(row, data) {
  const words = { site: row.site, tower: towerText(row.tower), province: row.province, category: row.category, paid: row.bonus ? data.paid.bonus : data.paid.advance }
  const lines = data.types[row.type].lines.map((l) => ({ text: l.text.replace(/\{(\w+)\}/g, (_, key) => words[key]), amount: Math.round(row.amount * l.share) }))
  lines[lines.length - 1].amount += row.amount - lines.reduce((sum, l) => sum + l.amount, 0)
  return lines
}

/** The Excel file: one sheet of IFS lines, one of sites. */
export const sheetsOf = (rows, data) => [
  { name: 'PO lines', rows: [['PO type', 'Site ID', 'Contractor', 'Description', 'Amount (IRR)'], ...rows.flatMap((r) => linesOf(r, data).map((l) => [typeOf(r.type).name, r.site, r.contractor, l.text, l.amount]))] },
  { name: 'Sites', rows: [['PO type', 'Site ID', 'Province', 'Tower', 'Contractor', 'Category', 'No advance payment', 'Amount (IRR)'],
    ...rows.map((r) => [typeOf(r.type).name, r.site, r.province, towerName(r.tower), r.contractor, r.category, r.bonus ? 'Yes' : 'No', r.amount])] },
]

/** The empty file that the PMO fills. */
export const TEMPLATE = [{ name: 'Request', rows: [['Site ID', 'PO type', 'Province', 'Tower', 'Contractor'], ['E1001', 'Classic', 'Kerman', 'WCS 48', ''], ['E1002', 'Classic star −SA', 'Fars', 'WCS 54', ''], ['E1003', 'TI', 'Gilan', 'NB 36', '']] }]
