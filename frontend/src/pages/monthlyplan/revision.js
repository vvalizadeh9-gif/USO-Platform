// Which of the running month's plans can be revised, and how the link to that
// panel reads.
import { PLAN_CARDS } from './streams'

/** The streams with an approved number in force, or a request waiting. */
export const revisionRows = (running) =>
  PLAN_CARDS.map((stream) => ({ stream, planning: running[stream.key].planning })).filter(
    ({ planning }) => planning.in_force_count != null || planning.status === 'RevisionRequested',
  )

/** Offered only while the server says the window (until day 15) is open. */
export const canAskRevision = (planning) =>
  Boolean(planning.revision_open) && planning.status !== 'RevisionRequested' && planning.in_force_count != null

/** What already happened, so an answer is not missed behind the link. */
export function revisionNote(rows) {
  const has = (status) => rows.some((r) => r.planning.status === status)
  if (has('RevisionReturned')) return 'the PM answered'
  return has('RevisionRequested') ? 'request with the PM' : null
}
