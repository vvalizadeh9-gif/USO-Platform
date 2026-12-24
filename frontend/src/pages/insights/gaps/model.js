// Insights > Lifecycle gaps (UEP-80): the words of the six gaps, and the
// arithmetic the page does on one `/gaps/overview` answer.
import { fmtCount } from '../../../components/insights-kit/format'
import { siteRecordPath } from '../../../lib/explorerLinks'
import { provinceName } from '../../../lib/provinceNames'

/**
 * One entry per gap of the API. `name` is on the card, `title` heads the side
 * panel, `open` and `rest` name the red and the grey squares, `base` says what
 * the gap is counted from. `other` is the authority whose state stands beside
 * a village; the two "one approved" gaps say it in their title already.
 */
export const GAPS = Object.freeze({
  pending_ict: { name: 'ICT pending', title: 'Pending ICT approval', open: 'ICT pending', rest: 'ICT approved', base: 'drive-tested', other: 'cra' },
  pending_cra: { name: 'CRA pending', title: 'Pending CRA approval', open: 'CRA pending', rest: 'CRA approved', base: 'drive-tested', other: 'ict' },
  ict_remained: { name: 'CRA approved, ICT waiting', title: 'CRA approved, ICT waiting', open: 'ICT waiting', rest: 'Accepted', base: 'CRA-approved' },
  cra_remained: { name: 'ICT approved, CRA waiting', title: 'ICT approved, CRA waiting', open: 'CRA waiting', rest: 'Accepted', base: 'ICT-approved' },
  // Mojri is compared with every approved village, drive test done or not.
  ict_missing_in_mojri: { name: 'ICT, not in Mojri', title: 'ICT approved, missing in Mojri', open: 'Missing', rest: 'In Mojri', base: 'ICT-approved', mojri: true },
  cra_missing_in_mojri: { name: 'CRA, not in Mojri', title: 'CRA approved, missing in Mojri', open: 'Missing', rest: 'In Mojri', base: 'CRA-approved', mojri: true },
})

/** The three cards, ICT over CRA in each. */
const CARDS = [
  { key: 'waiting', title: 'Waiting for approval', gaps: ['pending_ict', 'pending_cra'] },
  { key: 'one', title: 'One approved, one waiting', gaps: ['ict_remained', 'cra_remained'] },
  { key: 'mojri', title: 'Missing in Mojri', gaps: ['ict_missing_in_mojri', 'cra_missing_in_mojri'], mojri: true },
]

/** The cards of a user; the Mojri one only for a role with that section. */
export const cardsFor = (seesMojri) => CARDS.filter((card) => seesMojri || !card.mojri)

/** "Group by" in the side panel. A link may also ask for the contractor. */
export const GROUPINGS = [
  { value: 'province', label: 'Province' },
  { value: 'coordinator', label: 'Coordinator' },
  { value: 'region', label: 'CRA region' },
  { value: 'rm', label: 'Reg. manager' },
]
const LENSES = [...GROUPINGS.map(({ value }) => value), 'contractor']

export const lensOf = (asked) => (LENSES.includes(asked) ? asked : LENSES[0])

export const villages = (n) => `${fmtCount(n)} ${n === 1 ? 'village' : 'villages'}`

/** A share in whole percent. A few villages are never shown as 0%. */
export function shareText(n, base) {
  if (!base || !n) return '0%'
  return n / base < 0.01 ? '<1%' : `${Math.round((n / base) * 100)}%`
}

const MOST_SQUARES = 100
const ROUND = [1, 2, 5]

/** How many villages one square stands for: one round number for the whole
 * page, so that two gaps can be compared by eye. */
export function squareSize(gaps) {
  const most = Math.max(0, ...gaps.map(({ base }) => base)) / MOST_SQUARES
  for (let ten = 1; ; ten *= 10) {
    const size = ROUND.find((n) => n * ten >= most)
    if (size) return size * ten
  }
}

/** The approved villages of Mojri's base that have no finished drive test:
 * the other card counts the same approvals among drive-tested villages. */
const TESTED_BASE = { ict_missing_in_mojri: 'cra_remained', cra_missing_in_mojri: 'ict_remained' }
export const notTested = (key, gaps) => Math.max(0, gaps[key].base - (gaps[TESTED_BASE[key]]?.base ?? gaps[key].base))

/**
 * What a gap's squares are made of: the gap, the cells of Mojri's file nobody
 * could read (they count as part of the gap), and the rest of the base.
 *
 * @returns {{ mark: string, label: string, n: number }[]} the rest comes last
 */
export function partsOf(key, { count, base, needs_look: unclear = 0 }) {
  const { open, rest } = GAPS[key]
  return [
    { mark: 'rejected', label: open, n: count - unclear },
    { mark: 'waiting', label: 'Unclear in file', n: unclear },
    { mark: 'rest', label: rest, n: base - count },
  ]
}

/**
 * Which part each square belongs to, as an index into `parts`; `size` villages
 * a square. A part above 0 has at least one square.
 */
export function squaresOf(parts, size) {
  const total = parts.reduce((sum, part) => sum + part.n, 0)
  const all = Math.max(Math.ceil(total / size), parts.filter((part) => part.n).length)
  let sum = 0
  let end = 0
  const ends = parts.map(({ n }, i) => {
    sum += n
    const later = parts.slice(i + 1).filter((part) => part.n).length
    if (n) end = Math.min(all - later, Math.max(end + 1, Math.round((sum / total) * all)))
    return end
  })
  return Array.from({ length: all }, (_, square) => ends.findIndex((at) => square < at))
}

const OWNED = 'owned'

/** Who holds a gap: largest first, holders with none left out, and the
 * villages that belong to nobody last. */
export function holdersOf(rows) {
  const held = rows.filter((row) => row.count > 0)
  const isOwned = (row) => row.attribution === OWNED
  return [...held.filter(isOwned), ...held.filter((row) => !isOwned(row))]
}

/** Why nobody owns a row's villages, or '' for a real holder. */
export function whyNobody(attribution, unmapped = []) {
  if (attribution === 'unknown_province') return 'The CPM province cell matched none of the 31.'
  if (attribution === 'unmapped') return `No current owner in the province mapping${unmapped.length ? `: ${unmapped.join(', ')}` : ''}.`
  if (attribution === 'unassigned') return 'No DT SC contractor on the work item.'
  return ''
}

export const sumOf = (rows) => rows.reduce((sum, row) => sum + row.count, 0)

/** Said out loud when the rows do not make the gap's number; '' when they do. */
export function sumWarning(sum, count) {
  if (sum === count) return ''
  return `The rows add up to ${fmtCount(sum)}, not ${fmtCount(count)}. Do not act on this list until it is fixed.`
}

const STATES = { Approved: 'approved', Rejected: 'rejected', NotFiled: 'not filed' }

/** What stands beside a village: only what the title does not say yet. */
export function stateOf(key, village) {
  if (GAPS[key].mojri) return village.mojri === 'needs_look' ? 'Unclear in file' : 'Missing'
  const { other } = GAPS[key]
  return other ? `${other.toUpperCase()} ${STATES[village[`${other}_status`]] ?? 'pending'}` : ''
}

/** One village of a gap, as the kit's village list reads it. */
export const villageLine = (village, { gapKey, lens, mayOpenSites }) => ({
  code: village.village_code,
  site: `Site ${village.site_code}`,
  place: lens === 'province' ? village.contractor : provinceName(village.province),
  aside: stateOf(gapKey, village),
  to: mayOpenSites ? siteRecordPath(village.work_item_id, village.village_code) : undefined,
})
