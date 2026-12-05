// ICT / CRA filing (UEP-32): the status buckets, the filling panel's rules and
// Fill by letter's code parsing, as plain functions the pages and tests share.
// The server decides every state and checks every save again; this words the
// buckets and builds the request.
import { fileIds, isUploading } from '../../lib/letterFiles'
import { letterDateError, letterDateIso, letterNumberError } from '../../lib/letterRules'

export const APPROVED = 'approved'
export const REJECTED = 'rejected'

/** Status buckets, in the server's order (services/acceptance_cases/filing_view.py). */
export const BUCKETS = {
  not_filled: { label: 'Not filled', color: '--uep-case-waiting', pill: 'Not filled' },
  rejected: { label: 'Rejected', color: '--uep-case-rejected', pill: 'Rejected' },
  waiting: { label: (authority) => `Waiting for ${authority}`, color: '--uep-waiting-soft', pill: 'Waiting' },
  rejected_teams: { label: 'Rejected · teams', color: '--uep-rejected-soft', pill: 'Rejected' },
  in_validation: { label: 'In validation', color: '--uep-validation-grey', pill: 'In validation' },
}

const bucketLabel = (key, authority) => {
  const label = BUCKETS[key].label
  return typeof label === 'function' ? label(authority) : label
}

/** The status card's chip groups: one unlabelled group for staff, two for a contractor. */
export function bucketGroups(isContractor, authority, counts = {}) {
  const chip = (key, label) => ({ key, label: label || bucketLabel(key, authority), color: BUCKETS[key].color, count: counts[key] || 0 })
  if (!isContractor) {
    return [{ caption: null, chips: ['not_filled', 'rejected', 'waiting', 'in_validation'].map((k) => chip(k)) }]
  }
  return [
    { caption: 'Your action', chips: [chip('not_filled'), chip('rejected', 'Rejected · yours')] },
    { caption: 'With others', chips: [chip('waiting'), chip('rejected_teams'), chip('in_validation')] },
  ]
}

/** Segments of the stacked bar, chips with zero left out. */
export const barSegments = (groups) => groups.flatMap((g) => g.chips).filter((c) => c.count > 0)

/** Not a status bucket: the villages returned in validation (UEP-40), which
 * Home's "Returned" row opens. */
export const RETURNED = 'returned'

export const filterRows = (rows, bucket) => {
  if (!bucket) return rows
  if (bucket === RETURNED) return rows.filter((r) => r.returned)
  return rows.filter((r) => r.status_bucket === bucket)
}

/** The row's short status pill and the category for its title. */
export function statusPill(row) {
  const pill = BUCKETS[row.status_bucket]?.pill || 'Waiting'
  return { label: pill, tone: row.status_bucket, title: row.state === REJECTED ? row.category || undefined : undefined }
}

/** The panel's "Now" pill: status, with the category when rejected. */
export function nowLabel(row) {
  const { label } = statusPill(row)
  return row.state === REJECTED && row.category ? `${label} · ${row.category}` : label
}

/** UEP-41: the panel header's one status pill, with the days in basket. */
export function headPill(row, authority) {
  const days = `${row.days_in_basket} d`
  if (row.in_validation) return { label: `In validation · ${days}`, tone: 'in_validation' }
  if (row.state === REJECTED) return { label: `Rejected · ${days}`, tone: 'rejected' }
  return { label: `Waiting for ${authority} · ${days}`, tone: 'waiting' }
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayMonthOf = (d) => `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`

/**
 * UEP-41: the one latest-event row under the panel header, or null when the
 * village has none: returned in validation, rejected (the day it entered the
 * basket), else its latest comment.
 */
export function latestEvent(row, today = new Date()) {
  const back = row.returned
  if (back) {
    const who = back.by ? `${back.by}${back.role ? ` (${back.role})` : ''}` : 'the reviewer'
    const at = back.at ? ` · ${dayMonthOf(new Date(back.at))}` : ''
    return { kind: 'returned', title: `Returned by ${who}${at}`, text: back.reason || null }
  }
  if (row.state === REJECTED) {
    const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (row.days_in_basket || 0))
    return { kind: 'rejected', title: ['Rejected', row.category, dayMonthOf(since)].filter(Boolean).join(' · '), text: null }
  }
  const c = row.last_comment
  if (c?.text) {
    return { kind: 'comment', title: ['Comment', c.by, c.age_days != null ? `${c.age_days} d ago` : null].filter(Boolean).join(' · '), text: c.text }
  }
  return null
}

/** The History popover's steps: status steps only, comments stay in the basket's panel. */
export const popoverSteps = (history) => (history?.steps || []).filter((s) => s.status_step)

/** Technologies the panel offers: requested and not already approved. */
export const openTechs = (row) => (row?.techs || []).filter((t) => t.state !== APPROVED).map((t) => t.tech)

/** A village's result from its picks: rejected wins; all open approved approves. */
export function villageOutcome(picks, open) {
  const results = open.map((t) => picks[t]).filter(Boolean)
  if (!results.length) return 'none'
  if (results.includes(REJECTED)) return REJECTED
  return results.length === open.length ? APPROVED : 'partial'
}

/** Picks with every open tech approved (the "All approved" link and Fill by letter's default). */
export const allApproved = (open) => Object.fromEntries(open.map((t) => [t, APPROVED]))

/** Toggle one tech: a second click on the pressed side clears it. */
export function togglePick(picks, tech, result) {
  const next = { ...picks }
  if (next[tech] === result) delete next[tech]
  else next[tech] = result
  return next
}

/** UEP-35: on a partial pick, the techs set and the techs left waiting. */
export function partialSplit(picks, open) {
  return { set: open.filter((t) => picks[t]), left: open.filter((t) => !picks[t]) }
}

/** The panel footer's left text. */
export function footerText(outcome, picks, open, basket) {
  if (outcome === REJECTED) return { text: `Village rejected · to ${basket || 'a basket'}`, tone: 'rejected' }
  if (outcome === APPROVED) return { text: 'Village approved', tone: 'approved' }
  if (outcome === 'partial') {
    const { set, left } = partialSplit(picks, open)
    return { text: `${set.join(', ')} approved · ${left.join(', ')} waiting`, tone: 'neutral' }
  }
  return { text: 'No status change', tone: 'neutral' }
}

/** True when a letter goes with this save (any technology was set). */
export const needsLetter = (outcome) => outcome !== 'none'

/**
 * UEP-35: everything stopping a save, per field, in words, in screen order.
 * Empty when the save can go. Scan and Attachments are optional.
 */
export function panelProblems({ outcome, category, comment, letter, today }) {
  const problems = {}
  if (outcome === REJECTED && !category) problems.category = 'Pick a category.'
  if (needsLetter(outcome)) {
    const no = letterNumberError(letter.no)
    const date = letterDateError(letter.date, today)
    if (no) problems.no = no
    if (date) problems.date = date
    if (isUploading(letter)) problems.files = 'Wait for the files to finish uploading.'
  }
  if (!String(comment || '').trim()) problems.comment = 'Add a comment.'
  return problems
}

/** "Fix 2 fields to save", or the one problem's own words. */
export function problemSummary(problems) {
  const list = Object.values(problems)
  if (!list.length) return null
  return list.length === 1 ? list[0] : `Fix ${list.length} things to save`
}

/** POST /acceptance/cases/update for a letter: one item per village. */
export function itemsBody({ authority, comment, letter, items, requestId }) {
  return {
    authority, comment: comment.trim(), letter_no: letter.no.trim(), letter_date: letterDateIso(letter.date),
    scan_ids: fileIds(letter), request_id: requestId,
    items: items.map(({ villageId, picks, category }) => ({
      village_id: villageId, techs: picks,
      category: Object.values(picks).includes(REJECTED) ? category : null,
    })),
  }
}

/** "Save comment": no status change, whatever the village's state. */
export const commentBody = ({ authority, villageId, comment, requestId }) => ({
  authority, village_ids: [villageId], choice: 'comment', comment: comment.trim(), request_id: requestId,
})

/** The basket a rejection category sends a village to, in words. */
export function basketFor(category, contractor) {
  if (!category) return null
  if (category.basket_role === 'Contractor') return contractor || 'Contractor'
  if (category.basket_role === 'PM') return 'PM'
  return category.label
}

/** ↑ / ↓: the row before or after, clamped. */
export function stepRow(rows, villageId, delta) {
  if (!rows.length) return null
  const i = rows.findIndex((r) => r.village_id === villageId)
  return rows[Math.min(rows.length - 1, Math.max(0, i < 0 ? 0 : i + delta))].village_id
}

/** After a save: the next row, or the previous when it was the last. */
export function afterSave(rows, villageId) {
  const i = rows.findIndex((r) => r.village_id === villageId)
  if (i < 0) return rows[0]?.village_id ?? null
  return (rows[i + 1] || rows[i - 1])?.village_id ?? null
}

// ---------------------------------------------------------------------------
// Fill by letter (§3)
// ---------------------------------------------------------------------------
/** Codes typed or pasted: space, comma or new line separated. */
export const parseCodes = (text) => String(text || '').split(/[\s,،;]+/).map((t) => t.trim()).filter(Boolean)

const fileable = (row) => !row.read_only && !row.in_validation && openTechs(row).length > 0
const norm = (s) => String(s || '').trim().toLowerCase()

/** One chip per code: a site adds its pending villages, a village adds one,
 * anything else is not found. Villages in validation are never added. */
export function resolveCode(code, rows) {
  const key = norm(code)
  const village = rows.find((r) => norm(r.village_code) === key)
  if (village) {
    return { code, kind: 'village', villageIds: fileable(village) ? [village.village_id] : [] }
  }
  const site = rows.filter((r) => norm(r.site_code) === key)
  if (site.length) return { code, kind: 'site', villageIds: site.filter(fileable).map((r) => r.village_id) }
  return { code, kind: 'missing', villageIds: [] }
}

/** The grid's villages, once each, in the order their chips were added. */
export function lettersVillages(chips) {
  return [...new Set(chips.flatMap((c) => c.villageIds))]
}

/** Footer figures for Fill by letter. */
export function letterSummary(villageIds, picksById, categoryById) {
  let approved = 0
  let rejected = 0
  let needCategory = 0
  for (const id of villageIds) {
    if (Object.values(picksById[id] || {}).includes(REJECTED)) {
      rejected += 1
      if (!categoryById[id]) needCategory += 1
    } else approved += 1
  }
  return { approved, rejected, needCategory }
}
