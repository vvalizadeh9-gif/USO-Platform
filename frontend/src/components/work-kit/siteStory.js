// The words of a site's history (UEP-83). The server says what happened
// (`kind`), to what (`subject`), in which part of the way and which round of it
// (`phase`, `phase_round`); the sentences are written here.

/** @typedef {{ at: string | null, kind: string, title: string, detail?: string, actor?: string, aging?: string,
 *   phase: string, phase_round: number, subject?: string }} SiteEvent */

const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`
const same = (event) => event.title

/** kind -> icon, tone, title, and the line under it when it is not `detail`. */
const KINDS = {
  on_air: { icon: 'tests', title: () => 'On air' },
  assigned: { icon: 'assign', title: () => 'Assigned for a health check', note: (e) => e.subject },
  failed: { icon: 'close', tone: 'bad', title: (e) => `Rejected: ${e.subject || 'health check'} not normal` },
  passed: { icon: 'tick', tone: 'good', title: () => 'Passed' },
  routed: { icon: 'basket', title: (e) => `Sent to ${e.subject}` },
  confirmed: { icon: 'arrow', title: () => 'Ready for drive test' },
  reroute: { icon: 'arrow', title: (e) => `Asked to move it to ${e.subject}` },
  fixed: { icon: 'renew', tone: 'good', title: (e) => `Fixed by ${e.subject || 'the team'}` },
  dt_assigned: { icon: 'assign', title: () => 'Assigned for a drive test', note: (e) => e.subject },
  dt_returned: { icon: 'back', title: () => 'Returned by the contractor' },
  dt_submitted: { icon: 'upload', title: () => 'Drive test sent', note: (e) => (e.subject ? plural(Number(e.subject), 'SSV report') : null) },
  dt_rejected: { icon: 'back', tone: 'bad', title: (e) => (e.detail ? `Sent back: ${e.detail}` : 'Sent back'), note: () => null },
  dt_approved: { icon: 'tick', tone: 'good', title: () => 'Confirmed as drive-tested' },
  submitted: { icon: 'submit', title: same },
  raised: { icon: 'bell', title: same },
  resent: { icon: 'renew', title: same },
  in_mojri: { icon: 'tick', tone: 'good', title: same },
}

/** One event as the timeline shows it. @param {SiteEvent} event */
export function eventWords(event) {
  const kind = KINDS[event.kind] ?? { icon: 'info', title: same }
  const note = kind.note ? kind.note(event) : event.detail
  const by = event.actor && event.actor !== note ? event.actor : null
  const aging = event.aging?.replace(/ · /g, ', ')
  return { icon: kind.icon, tone: kind.tone, title: kind.title(event), note: note || null, by: [by, aging].filter(Boolean).join(', ') || null }
}

const PHASES = {
  start: () => 'Start',
  health_check: (round) => `Health check, round ${round}`,
  drive_test: (round) => `Drive test, round ${round}`,
  submission: () => 'Submission to ICT',
}

/** The events, newest first as they came, in one block per round.
 * @param {SiteEvent[]} events @returns {{ name: string, events: SiteEvent[] }[]} */
export function storyBlocks(events) {
  const blocks = []
  for (const event of events) {
    const name = PHASES[event.phase]?.(event.phase_round) ?? 'Other'
    if (blocks.at(-1)?.name === name) blocks.at(-1).events.push(event)
    else blocks.push({ name, events: [event] })
  }
  return blocks
}

/** Where a site is now, by the step GET /hc/sites/history gives. `at` is its
 * place on the path of four. */
const STEPS = {
  hc_assign: { at: 1, words: 'Waiting for a health check' },
  hc_check: { at: 1, words: 'In health check' },
  hc_decide: { at: 1, words: 'Result to decide' },
  fixing: { at: 1, words: 'Problematic' },
  dt_assign: { at: 2, words: 'Waiting for a drive test' },
  dt_test: { at: 2, words: 'With contractor, drive test' },
  dt_review: { at: 2, words: 'Drive test in review' },
  dt_done: { at: 3, words: 'Drive-tested, not submitted' },
  submitted: { at: 3, words: 'Submitted to ICT' },
}

/** @param {{ step: string, teams?: string[] }} site */
export function stepNow({ step, teams = [] }) {
  const words = STEPS[step]?.words ?? step
  return teams.length ? `${words}, ${teams.join(' and ')}` : words
}

export const PATH_STEPS = [['On air', 'tests'], ['Health check', 'checks'], ['Drive test', 'tests'], ['Submitted', 'submit']]

/** @returns {{ at: number, state: 'now' | 'bad' | 'all' }} */
export function pathPlace(step) {
  return { at: STEPS[step]?.at ?? 0, state: step === 'submitted' ? 'all' : step === 'fixing' ? 'bad' : 'now' }
}
