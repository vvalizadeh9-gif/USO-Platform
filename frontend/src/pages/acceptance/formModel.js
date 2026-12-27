// The form of one village (UEP-82): what it holds, what still stops a save in
// words, its footer, and the request it becomes. Plain functions.
import { fileIds, isUploading } from '../../lib/letterFiles'
import { letterDateError, letterDateIso, letterNumberError } from '../../lib/letterRules'
import { shamsiDay } from '../../lib/shamsi'
import { APPROVED, REJECTED, hasRejection, openTechs, outcomeOf } from './villageModel'
import { ownerOn } from './reasonModel'

export const blankLetter = () => ({ no: '', date: '', scans: [], attachments: [], comment: '' })

/** A form for one act. A village that was returned starts with what was filed. */
export function blankForm(row, act) {
  const form = { ...blankLetter(), act, picks: {}, category: '', owner: '' }
  if (act === 'owner') return { ...form, category: row.category_code ?? '', owner: row.owner_role ?? '' }
  const back = act === 'letter' && row.returned
  if (!back) return form
  return {
    ...form, picks: { ...back.techs }, category: back.category ?? '', owner: back.owner_role ?? '',
    no: back.letter_no ?? '', date: shamsiDay(back.letter_date), comment: back.comment ?? '',
  }
}

const FIELDS = ['act', 'no', 'date', 'comment', 'category', 'owner']
/** Whether the person changed anything since the form was blank. */
export function isChanged(form, blank) {
  return FIELDS.some((key) => form[key] !== blank[key])
    || JSON.stringify(Object.entries(form.picks).sort()) !== JSON.stringify(Object.entries(blank.picks).sort())
    || form.scans.length + form.attachments.length > 0
}

/** The village keeps its reason and its owner, so only the comment is new. */
export const isSameReason = (form, row) => form.category === (row.category_code ?? '') && form.owner === (row.owner_role ?? '')

const resultOf = (form, row) => (form.act === 'letter' ? outcomeOf(form.picks, openTechs(row)) : 'none')
const needsReason = (form, row) => form.act === 'owner' || resultOf(form, row) === REJECTED

/** @returns {Record<string, string>} the letter's problems by field */
export function letterProblems(letter, today) {
  const no = letterNumberError(letter.no)
  const date = letterDateError(letter.date, today)
  return { ...(no && { no }), ...(date && { date }) }
}
export const fileProblem = (letter) => (isUploading(letter) ? { files: 'Wait for the files to finish uploading.' } : {})

function reasonProblems(form, row) {
  if (!needsReason(form, row) || (form.act === 'owner' && isSameReason(form, row))) return {}
  if (!form.category) return { category: 'Pick a reason.' }
  return form.owner ? {} : { owner: 'Pick an owner.' }
}

/** A letter that rejects nothing needs no words. */
export const isCommentOptional = (form, row) => form.act === 'letter' && [APPROVED, 'partial'].includes(resultOf(form, row))

function commentProblem(form, row) {
  if (form.comment.trim() || isCommentOptional(form, row)) return {}
  if (form.act === 'recover') return { comment: 'Write what was fixed.' }
  return { comment: form.act === 'letter' && needsReason(form, row) ? 'Write why it is rejected.' : 'Add a comment.' }
}

/** Everything that stops a save, in the order of the screen. */
export function formProblems(form, row, today) {
  return {
    ...reasonProblems(form, row),
    ...(resultOf(form, row) === 'none' ? {} : letterProblems(form, today)),
    ...(form.act === 'letter' || form.act === 'recover' ? fileProblem(form) : {}),
    ...commentProblem(form, row),
  }
}

/** The one problem in its own words, or how many there are. */
export function problemLine(problems, goal = 'save') {
  const list = Object.values(problems)
  return list.length > 1 ? `Fix ${list.length} things to ${goal}` : list[0] ?? ''
}

/** What the server refused, by the form's own fields. */
const SERVER_FIELDS = { letter_no: 'no', letter_date: 'date', scan: 'files', attachment: 'files', category: 'category', owner: 'owner', comment: 'comment' }
export function serverProblems(err) {
  const errors = err?.response?.data?.detail?.errors ?? []
  return Object.fromEntries(errors.filter((e) => SERVER_FIELDS[e.field] && e.message).map((e) => [SERVER_FIELDS[e.field], e.message]))
}

// ---- The footer ----
function letterLine(form, row) {
  const open = openTechs(row)
  const set = open.filter((tech) => form.picks[tech])
  const left = open.filter((tech) => !form.picks[tech])
  return {
    rejected: { text: 'Village rejected', tone: 'bad' },
    approved: { text: 'Village approved', tone: 'good' },
    partial: { text: `${left.join(', ')} still waiting, ${set.join(', ')} set` },
    none: { text: 'No result yet' },
  }[resultOf(form, row)]
}

function commentLine(row) {
  if (!row.in_validation) return `${row.basket_owner} is recovering it`
  return `MTN is checking the ${row.recovery?.status === 'waiting' ? 'recovery' : 'letter'}`
}

function ownerLine(form, row, book) {
  if (isSameReason(form, row)) return `With ${row.basket_owner}`
  return form.owner && form.owner !== row.owner_role ? `Goes to ${ownerOn(book, form.owner, row)}` : 'Same owner'
}

/** What the save will do, in a few words. @returns {{ text: string, tone?: 'good' | 'bad' }} */
export function footLine(form, row, book, { landsDirectly }) {
  if (form.act === 'recover') return { text: landsDirectly ? `Goes back to ${row.contractor || 'the contractor'}` : 'Goes to MTN for approval' }
  if (form.act === 'comment') return { text: commentLine(row) }
  if (form.act === 'owner') return { text: ownerLine(form, row, book) }
  return letterLine(form, row)
}

/** A form that only leaves a comment, whatever its tab. */
export const isCommentOnly = (form, row) => form.act === 'comment'
  || (form.act === 'owner' && isSameReason(form, row))
  || (form.act === 'letter' && resultOf(form, row) === 'none')

/** A letter's button stays grey until a result is entered. */
export const needsResult = (form, row) => form.act === 'letter' && resultOf(form, row) === 'none'

export const saveLabel = (form, row) => {
  if (form.act === 'recover') return 'Recovered'
  if (form.act !== 'letter' && isCommentOnly(form, row)) return 'Save comment'
  return form.act === 'owner' ? 'Save change' : 'Submit and next'
}

/** The technologies a letter decides and the ones it leaves, when it leaves some. */
export function partOfResult(form, row) {
  if (resultOf(form, row) !== 'partial') return null
  const open = openTechs(row)
  return { set: open.filter((tech) => form.picks[tech]), left: open.filter((tech) => !form.picks[tech]) }
}

// ---- The requests ----
/** The reason and owner of a village, only when it is rejected; its comment always. */
export const reasonBody = (picks, why) => ({
  ...(hasRejection(picks) ? { category: why.category, owner: why.owner || undefined } : { category: null }),
  ...(why.comment?.trim() ? { comment: why.comment.trim() } : {}),
})

/** One letter over its villages. @param {{ row: object, picks: object, why: object }[]} items */
export const letterBody = ({ authority, letter, items, requestId }) => ({
  authority, comment: letter.comment.trim(), letter_no: letter.no.trim(), letter_date: letterDateIso(letter.date),
  scan_ids: fileIds(letter), request_id: requestId,
  items: items.map(({ row, picks, why }) => ({ village_id: row.village_id, techs: picks, ...reasonBody(picks, why) })),
})

export const recoverBody = ({ authority, row, form, requestId }) => ({
  authority, village_ids: [row.village_id], choice: 'waiting', comment: form.comment.trim(),
  scan_ids: fileIds(form), request_id: requestId,
})

export const commentBody = ({ authority, villageIds, comment, requestId }) => ({
  authority, village_ids: villageIds, choice: 'comment', comment: comment.trim(), request_id: requestId,
})

export const ownerBody = ({ form, requestId }) => ({
  category: form.category, owner: form.owner, comment: form.comment.trim(), request_id: requestId,
})
