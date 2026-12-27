// Fill by letter (UEP-82): one letter, many villages. The villages start as
// approved; a rejected one gets its own reason, owner and comment. An approved
// one may have a comment too.
import { blankLetter, fileProblem, letterProblems } from './formModel'
import { allApproved, canFill, hasRejection } from './villageModel'

export const blankMany = () => ({ ...blankLetter(), rows: [], refused: [], picks: {}, whys: {} })

const BLANK_WHY = { category: '', owner: '', comment: '' }
export const whyOf = (letter, id) => letter.whys[id] ?? BLANK_WHY

/** The pasted text as lines of one village each: a line may hold several
 * pairs, and a header row of an Excel paste has no digits. */
export const pastedLines = (text) => String(text).split(/[\n\r,،;]+/)
  .flatMap((line) => (/\S-\S+\s+\S+-\S/.test(line) ? line.split(/\s+/) : [line]))
  .map((line) => line.trim())
  .filter((line) => /\p{Nd}/u.test(line))

/** The letter with what the server found, each village and each refused line once. */
export function withFound(letter, { villages, refused }) {
  const have = new Set(letter.rows.map((row) => row.village_id))
  const fresh = villages.filter((row) => !have.has(row.village_id))
  const known = new Set(letter.refused.map((r) => r.line))
  return {
    ...letter,
    rows: [...letter.rows, ...fresh],
    refused: [...letter.refused, ...refused.filter((r) => !known.has(r.line))],
    picks: { ...Object.fromEntries(fresh.map((row) => [row.village_id, allApproved(row)])), ...letter.picks },
  }
}

export function withoutRow(letter, id) {
  const { [id]: _picks, ...picks } = letter.picks
  const { [id]: _why, ...whys } = letter.whys
  return { ...letter, rows: letter.rows.filter((row) => row.village_id !== id), picks, whys }
}

/** An approved village keeps only what is written about it. */
export const onlyComment = (whys, id) => {
  const { [id]: why, ...rest } = whys
  return why?.comment.trim() ? { ...rest, [id]: { ...BLANK_WHY, comment: why.comment } } : rest
}

export const allRowsApproved = (letter) => ({
  ...letter, whys: letter.rows.reduce((whys, row) => onlyComment(whys, row.village_id), letter.whys), picks: Object.fromEntries(letter.rows.map((row) => [row.village_id, allApproved(row)])),
})

export const isRejected = (letter, row) => hasRejection(letter.picks[row.village_id])

/** What a rejected village still misses. @returns {{ category?: true, owner?: true, comment?: true }} */
export const whyProblems = (why) => ({
  ...(why.category ? {} : { category: true }),
  ...(why.category && !why.owner ? { owner: true } : {}),
  ...(why.comment.trim() ? {} : { comment: true }),
})

/** Everything that stops the letter, in the order of the screen. */
export function manyProblems(letter, today) {
  const open = letter.rows.filter((row) => isRejected(letter, row) && Object.keys(whyProblems(whyOf(letter, row.village_id))).length)
  return {
    ...letterProblems(letter, today),
    ...fileProblem(letter),
    ...(letter.rows.length ? {} : { rows: 'Add the villages of the letter.' }),
    ...(open.length ? { whys: `${open.length} rejected ${open.length === 1 ? 'village needs' : 'villages need'} a reason and a comment.` } : {}),
  }
}

export const isStarted = (letter) => Boolean(letter.no || letter.date || letter.comment || letter.rows.length
  || letter.refused.length || letter.scans.length || letter.attachments.length)

/** The villages of the letter, as the request's items. */
export const letterItems = (letter) => letter.rows.map((row) => ({
  row, picks: letter.picks[row.village_id], why: whyOf(letter, row.village_id),
}))

// ---- Suggestions while typing ----
export const pairOf = (row) => `${row.site_code}-${row.village_code}`
const MOST = 7
const MOST_SITES = 3

/** Sites first, each with all its villages, then villages, that fit what is
 * typed and are not in the letter yet.
 * @returns {{ key: string, name: string, hint: string, rows: object[] }[]} */
export function suggestionsFor(text, villages, letter) {
  const wanted = text.trim().toLowerCase()
  const have = new Set(letter.rows.map((row) => row.village_id))
  const free = villages.filter((row) => canFill(row) && !have.has(row.village_id)
    && [pairOf(row), row.village_name].some((value) => String(value ?? '').toLowerCase().includes(wanted)))
  const bySite = new Map()
  for (const row of free) bySite.set(row.site_code, [...(bySite.get(row.site_code) ?? []), row])
  const sites = [...bySite].filter(([, rows]) => rows.length > 1).slice(0, MOST_SITES)
    .map(([site, rows]) => ({ key: `site-${site}`, name: site, hint: `all ${rows.length} villages`, rows }))
  const single = free.slice(0, MOST - sites.length)
    .map((row) => ({ key: String(row.village_id), name: pairOf(row), hint: row.village_name ?? '', rows: [row] }))
  return [...sites, ...single]
}
