// ICT / CRA validation (UEP-32 §4): the village inbox's grouping, selection
// and review requests, as plain functions. The server decides every rule.

/** The reason that says nothing by itself, so its note is required. */
export const REASON_OTHER = 'Other'

/** Return reasons offered in the select; the note adds detail per letter. */
export const RETURN_REASONS = [
  'Letter missing',
  'Attachment missing',
  'Wrong attachment',
  REASON_OTHER,
]

/** Rows grouped under their letters, in the server's letter order. */
export function groupByLetter(letters, rows, hidden = new Set()) {
  return letters
    .map((letter) => ({ letter, rows: rows.filter((r) => r.letter_id === letter.id && !hidden.has(r.submission_id)) }))
    .filter((g) => g.rows.length > 0)
}

/** A letter checkbox's state: 'none' | 'some' | 'all'. */
export function letterState(rows, selected) {
  const n = rows.filter((r) => selected.has(r.submission_id)).length
  if (!n) return 'none'
  return n === rows.length ? 'all' : 'some'
}

/** Ticking a letter selects all its villages; ticking it when all are selected clears them. */
export function toggleLetter(selected, rows) {
  const next = new Set(selected)
  const all = letterState(rows, selected) === 'all'
  for (const r of rows) {
    if (all) next.delete(r.submission_id)
    else next.add(r.submission_id)
  }
  return next
}

export function toggleOne(selected, id) {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** The due tag: "2 days late" or "3 days left". */
export const dueTag = (days) => {
  const n = Math.abs(days)
  return { text: `${n} ${n === 1 ? 'day' : 'days'} ${days < 0 ? 'late' : 'left'}`, late: days < 0 }
}

/** Tech chips: green filed approved, red filed rejected, outlined not filed. */
export const techState = (t) => (t.claimed_status === 'approved' ? 'approved' : t.claimed_status === 'rejected' ? 'rejected' : 'not_filed')

/** POST /acceptance/letters/review for one decision over many villages. The
 * reviewer's category (a code) goes only where it differs from the proposal. */
export function reviewBody({ authority, decision, rows, categories = {}, reason, note }) {
  const shared = [reason, note?.trim()].filter(Boolean).join(' · ')
  return {
    authority,
    decision,
    items: rows.map((r) => {
      const chosen = categories[r.submission_id]
      return {
        submission_id: r.submission_id,
        version: r.version,
        ...(decision === 'confirm' && r.has_rejection && chosen && chosen !== r.proposed_category ? { category: chosen } : {}),
      }
    }),
    ...(decision === 'return' ? { shared_reason: shared } : {}),
  }
}

/** The Excel row to highlight: the first whose cell equals the village code. */
export function matchRow(sheet, code) {
  if (!sheet || !code) return -1
  const key = String(code).trim().toLowerCase()
  return sheet.rows.findIndex((cells) => cells.some((c) => c != null && String(c).trim().toLowerCase() === key))
}
