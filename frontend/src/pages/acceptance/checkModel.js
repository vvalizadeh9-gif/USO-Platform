// ICT and CRA validation (UEP-82): the recovered villages and the filed
// letters as one list of groups, what is ticked, and the decisions as
// requests. Plain functions; the server decides every rule.
import { REVIEW_LETTERS, REVIEW_RECOVERIES } from './api'
import { countOf } from './words'

export const RECOVERED = 'recovered'

/** Recoveries and filings share the list, so each has a key of its own. */
const filingRow = (row, change) => ({
  ...row, key: `f${row.submission_id}`, isRecovery: false,
  techs: row.techs.map(({ tech, claimed_status: status }) => ({ tech, state: status ?? 'waiting' })),
  category: change?.category ?? row.proposed_category, reason: change?.reason ?? row.proposed_reason,
  owner: change?.owner ?? row.proposed_owner, ownerName: change?.ownerName ?? row.proposed_owner_name,
  comment: change?.comment ?? row.proposed_comment, isChanged: Boolean(change),
})
const recoveryRow = (row) => ({
  ...row, key: `r${row.case_id}`, isRecovery: true, has_rejection: false, ownerName: row.owner,
  techs: String(row.tech ?? '').split(/[\s,/+]+/).filter(Boolean).map((tech) => ({ tech, state: 'waiting' })),
})

/** The villages of an answer of the server, without the held ones.
 * @param {object | null} data @param {Record<string, object>} changes  a reason changed here, by row key
 * @param {Set<string>} held */
export function checkRows(data, changes, held) {
  if (!data) return []
  return [
    ...(data.recoveries ?? []).map(recoveryRow),
    ...data.rows.map((row) => filingRow(row, changes[`f${row.submission_id}`])),
  ].filter((row) => !held.has(row.key))
}

/** The numbers over the list; each one filters it. */
const PARTS = {
  late: { name: 'Late', late: true, test: (row) => row.late },
  rejection: { name: 'Rejected in letter', test: (row) => row.has_rejection },
  [RECOVERED]: { name: 'Recovered', test: (row) => row.isRecovery },
}
export const checkParts = (rows) => Object.entries(PARTS).map(([key, { name, late, test }]) => ({
  key, name, late, count: rows.filter(test).length,
}))
export const inPart = (rows, part) => (PARTS[part] ? rows.filter(PARTS[part].test) : rows)

/** The rows under their letters, as the server ordered them (late first), the
 * recovered villages on top.
 * @returns {{ id: string, letter: object | null, due: number, rows: object[] }[]} */
export function groupRows(rows, letters) {
  const recovered = rows.filter((row) => row.isRecovery)
  const groups = letters.map((letter) => ({
    id: `l${letter.id}`, letter, due: letter.due_days, rows: rows.filter((row) => !row.isRecovery && row.letter_id === letter.id),
  }))
  const top = { id: RECOVERED, letter: null, due: Math.min(...recovered.map((row) => row.due_days)), rows: recovered }
  return [top, ...groups].filter((group) => group.rows.length)
}

/** "2 days late", "3 days left", "Due today". */
export function dueWords(days) {
  if (!days) return { text: 'Due today', late: false }
  return { text: `${countOf(Math.abs(days), 'day')} ${days < 0 ? 'late' : 'left'}`, late: days < 0 }
}

// ---- Ticks ----
/** Recoveries and letters are decided in different ways, so ticks stay on one
 * kind: a tick on the other kind starts over. */
const sameKind = (ticks, row, rows) => rows.filter((r) => ticks.has(r.key) && r.isRecovery === row.isRecovery).map((r) => r.key)

export function tickOne(ticks, row, rows) {
  const next = new Set(sameKind(ticks, row, rows))
  if (!next.delete(row.key)) next.add(row.key)
  return next
}

/** All villages of a group, or none when all were ticked. */
export function tickGroup(ticks, group, rows) {
  const next = new Set(sameKind(ticks, group.rows[0], rows))
  const all = group.rows.every((row) => next.has(row.key))
  for (const row of group.rows) {
    if (all) next.delete(row.key)
    else next.add(row.key)
  }
  return next
}

// ---- Reasons that send a village back ----
const OTHER = 'Other'
/** Why a recovery goes back to its owner. A letter's reasons are Admin's. */
export const RECOVERY_REASONS = [
  { label: 'Not recovered yet', needs_note: false },
  { label: 'Proof is missing', needs_note: false },
  { label: OTHER, needs_note: true },
]
export const withNote = (reason, note) => [reason, note.trim()].filter(Boolean).join(', ')

/** @returns {{ reason?: string, note?: string }} */
export function returnProblems({ reason, note }, reasons) {
  if (!reason) return { reason: 'Pick a reason.' }
  return reasons.find((r) => r.label === reason)?.needs_note && !note.trim() ? { note: 'Say why in the note.' } : {}
}

/** What misses before another reason or owner can be kept. */
export function changeProblems({ category, owner, note }, book) {
  if (!category) return { category: 'Pick a reason.' }
  if (!owner) return { owner: 'Pick an owner.' }
  return book.needsWords(category, owner) && !note.trim() ? { note: 'Say why in the comment.' } : {}
}

// ---- Requests ----
export const CONFIRM = 'confirm'
export const RETURN = 'return'

const letterItem = (decision) => (row) => ({
  submission_id: row.submission_id, version: row.version,
  ...(decision === CONFIRM && row.isChanged
    ? { category: row.category, owner: row.owner, ...(row.comment ? { comment: row.comment } : {}) } : {}),
})

/** One decision over villages of one kind.
 * @returns {{ path: string, body: object }} */
export function decisionRequest({ authority, decision, rows, reason, requestId }) {
  if (rows[0].isRecovery) {
    return {
      path: REVIEW_RECOVERIES,
      body: {
        case_ids: rows.map((row) => row.case_id), decision: decision === CONFIRM ? 'approve' : 'return',
        ...(decision === RETURN ? { reason } : {}), request_id: requestId,
      },
    }
  }
  return {
    path: REVIEW_LETTERS,
    body: { authority, decision, items: rows.map(letterItem(decision)), ...(decision === RETURN ? { shared_reason: reason } : {}) },
  }
}

/** "3 villages confirmed", in the words of a letter or a recovery. */
export function decidedWords(rows, decision) {
  const { isRecovery } = rows[0]
  const count = countOf(rows.length, 'village')
  if (decision === CONFIRM) return `${count} ${isRecovery ? 'approved, back to the contractor' : 'confirmed'}`
  return `${count} ${isRecovery ? 'sent back to the owner' : 'returned'}`
}

/** A filing with a rejection and no reason cannot be confirmed. */
export const withoutReason = (rows) => rows.find((row) => row.has_rejection && !row.category) ?? null
