/** The site history (GET /explorer/sites/{id}/history) in words: which user
 * did what, one block per round, oldest first (UEP-81). */

const BLOCKS = { correction: 'Changes', start: 'Start', health_check: 'Health check', drive_test: 'Drive test', acceptance: 'ICT and CRA' }

const withDetail = (text) => (e) => `${text}${e.detail ? `: ${e.detail}` : ''}`
const toDetail = (text, before) => (e) => (e.detail ? `${text} ${before} ${e.detail}` : text)
const always = (text) => () => text

/** Every event: its icon, its words, and `good` or `bad` where it is an answer. */
const EVENTS = {
  record_corrected: { icon: 'edit', text: () => 'Record modified' },
  referral: { icon: 'arrow', text: always('Referral received') },
  imported: { icon: 'site', text: always('Added to UEP') },
  on_air: { icon: 'tick', tone: 'good', text: always('On air') },
  villages_added: { icon: 'village', text: (e) => (e.villages.length === 1 ? 'Village added' : 'Villages added') },
  villages_removed: { icon: 'village', text: (e) => (e.villages.length === 1 ? 'Village removed' : 'Villages removed') },
  check_assigned: { icon: 'hc-assign', text: toDetail('Assigned for a health check', 'to') },
  check_passed: { icon: 'tick', tone: 'good', text: always('Passed') },
  check_failed: { icon: 'close', tone: 'bad', text: withDetail('Rejected') },
  check_confirmed: { icon: 'tick', tone: 'good', text: always('Confirmed') },
  sent_to_team: { icon: 'send', text: toDetail('Sent', 'to') },
  move_asked: { icon: 'send', text: toDetail('Asked to move', 'to') },
  moved: { icon: 'arrow', text: toDetail('Moved', 'to') },
  fix_reported: { icon: 'fix-queue', text: toDetail('Called fixed', 'by') },
  fix_confirmed: { icon: 'fix-queue', tone: 'good', text: toDetail('Confirmed as fixed', 'by') },
  fixed: { icon: 'fix-queue', tone: 'good', text: toDetail('Fixed', 'by') },
  test_assigned: { icon: 'dt-assign', text: toDetail('Assigned for a drive test', 'to') },
  test_sent: { icon: 'drive-test', text: always('Drive test sent') },
  test_approved: { icon: 'tick', tone: 'good', text: always('Confirmed as drive-tested') },
  test_handed_back: { icon: 'left', tone: 'bad', text: withDetail('Handed back') },
  test_sent_back: { icon: 'left', tone: 'bad', text: withDetail('Sent back') },
  sent_to_ict: { icon: 'submissions', text: (e) => `Sent to ICT${e.detail ? `, batch ${e.detail}` : ''}` },
  sent_outside: { icon: 'submissions', text: always('Sent to ICT outside UEP') },
  request_sent: { icon: 'send', text: (e) => `Request sent to ${e.authority}` },
  letter_filed: { icon: 'letter', text: (e) => `${e.authority} letter filed` },
  letter_returned: { icon: 'left', tone: 'bad', text: (e) => withDetail(`${e.authority} letter returned`)(e) },
  approved: { icon: 'tick', tone: 'good', text: (e) => `Approved by ${e.authority}` },
  rejected: { icon: 'close', tone: 'bad', text: (e) => withDetail(`Rejected by ${e.authority}`)(e) },
  rejection_fixed: { icon: 'fix-queue', tone: 'good', text: (e) => `${e.authority} rejection fixed` },
  result_corrected: { icon: 'letter', text: (e) => withDetail(`${e.authority} result corrected`)(e) },
  reason_changed: { icon: 'letter', text: (e) => withDetail(`${e.authority} reason changed`)(e) },
}
const UNKNOWN = { icon: 'arrow', text: (e) => e.event.replaceAll('_', ' ') }

/** One line as the panel draws it. */
export function describe(event) {
  const { icon, tone = '', text } = EVENTS[event.event] ?? UNKNOWN
  return { icon, tone, text: text(event), by: [event.user, event.company].filter(Boolean).join(', ') || 'Not recorded' }
}

/** The whole history, or one village's: what is about it, and what is about the whole site. */
export const ofVillage = (events, code) =>
  (code ? events.filter((e) => !e.villages.length || e.villages.some((v) => v.code === code)) : events)

/** One block per round. The round is named only where there is a second one. */
export function blocksOf(events) {
  const blocks = []
  for (const event of events) {
    const last = blocks.at(-1)
    if (last?.block === event.block && last.round === event.round) last.events.push(event)
    else blocks.push({ block: event.block, round: event.round, events: [event] })
  }
  const twice = new Set(blocks.filter((b) => b.round > 1).map((b) => b.block))
  return blocks.map((b) => ({ ...b, name: twice.has(b.block) ? `${BLOCKS[b.block]}, round ${b.round}` : BLOCKS[b.block] }))
}
