/**
 * The Journey's words and shape (UEP-52), as plain data so it can be tested
 * without a browser. JourneyRibbon draws what this returns.
 *
 * - On Air, Health check, Assigned and Drive test sit at equal spacing; the
 *   days between two steps are a pill on the line, not a distance.
 * - After the drive test the line forks into two lanes, ICT and CRA. Sent to
 *   ICT is on the ICT lane; each lane has its own count and bar.
 * - A site that is not on air shows what CPM knows instead (referral, last
 *   stage) and the steps that follow.
 */
import { formatGregorian } from '../../lib/dates'
import { STEP_META, dayCount } from './explorerModel'

const MAIN_KEYS = ['on_air', 'health_check', 'assigned', 'dt_done']
const NAMES = { on_air: 'On air', health_check: 'Health check', assigned: 'Assigned', dt_done: 'Drive test' }

const dateOf = (step) => (step.state === 'done' ? formatGregorian(step.date) || '—' : null)

/** Whole days from an ISO date to `today`; null when either is missing. */
export function daysSince(iso, today) {
  if (!iso || !today) return null
  const days = Math.round((new Date(`${today}T00:00:00Z`) - new Date(`${iso}T00:00:00Z`)) / 86400000)
  return days >= 0 ? days : null
}

/** The four main steps: name, state, the line under the name, and the days pill. */
export function mainSteps(steps) {
  return MAIN_KEYS.map((key, i) => {
    const s = steps.find((x) => x.key === key)
    const gap = i > 0 && s.gap_days != null ? `${s.gap_days} d` : null
    const sub = s.state === 'done' ? dateOf(s)
      : s.state === 'in_progress' ? (s.gap_days != null ? `${s.gap_days} d so far` : 'In progress')
        : 'Not yet'
    return { key, name: NAMES[key], state: s.state, sub, gap }
  })
}

/** Whole days between two ISO dates; null when either is missing. */
const between = (from, to) => (from && to ? daysSince(from, to) : null)
const inDays = (n) => (n == null ? '' : ` · ${n} d`)

function laneLine(key, record) {
  const sent = record.journey.steps.find((s) => s.key === 'sent_to_ict')
  if (key === 'ict') {
    return sent?.state === 'done' ? `Sent to ICT${sent.date ? ` ${formatGregorian(sent.date)}` : ''}${inDays(sent.gap_days)}` : 'Not sent to ICT yet'
  }
  const waiting = record.journey.aging.oldest_pending
  return waiting && waiting.authority?.toLowerCase() === 'cra' ? `Waiting ${waiting.days} d` : ''
}

/** The ICT and CRA lanes. `started` false: acceptance has not begun. */
export function lanes(record, today) {
  const started = Boolean(record.acceptance_started)
  return ['ict', 'cra'].map((key) => {
    const lane = record.journey.lanes?.[key] || { approved: 0, total: 0, done_on: null }
    const all = started && lane.total > 0 && lane.approved === lane.total
    return {
      key,
      label: key.toUpperCase(),
      started,
      approved: lane.approved,
      total: lane.total,
      share: lane.total ? lane.approved / lane.total : 0,
      line: started ? laneLine(key, record) : '',
      count: started ? `${lane.approved} of ${lane.total}` : '—',
      note: !started ? 'after drive test' : all ? `All approved${lane.done_on ? ` · ${formatGregorian(lane.done_on)}` : ''}${inDays(between(record.general?.dt_date, lane.done_on))}` : `approved${inDays(between(record.general?.dt_date, today))}`,
      all,
    }
  })
}

/** The not-on-air view: referral, last CPM stage and the wait for on air. */
export function notOnAir(record, today) {
  const g = record.general
  const waiting = daysSince(g.referral_date, today)
  return {
    steps: [
      { key: 'referral', name: 'Referral', state: 'done', sub: formatGregorian(g.referral_date) || '—' },
      { key: 'cpm', name: 'CPM stage', state: 'done', sub: g.cpm_stage ? g.cpm_stage.replace(/_/g, ' ') : '—', persian: true },
      { key: 'on_air', name: 'On air', state: 'in_progress', sub: waiting != null ? `Waiting ${waiting} d` : 'Waiting' },
    ],
    after: ['on_air', 'health_check', 'assigned', 'dt_done', 'sent_to_ict', 'acceptance']
      .slice(1).map((k) => STEP_META[k].label),
    waiting,
  }
}

/** One sentence: where the site is and who it waits on. */
export function story(record, today) {
  const steps = record.journey.steps
  if (steps[0].state !== 'done') {
    const w = daysSince(record.general.referral_date, today)
    const stage = record.general.cpm_stage
    return `Not on air yet${stage ? ` · last CPM stage ${stage.replace(/_/g, ' ')}` : ''}${w != null ? ` · ${dayCount(w)} since referral` : ''}`
  }
  if (record.status.state === 'done') return 'Every village is approved by ICT and CRA'
  const waiting = record.journey.aging.oldest_pending
  if (record.acceptance_started && waiting) {
    const total = record.villages.length
    return `Waiting for ${waiting.authority} on ${waiting.villages} of ${total} ${total === 1 ? 'village' : 'villages'} · ${dayCount(waiting.days)}`
  }
  const open = steps.find((s) => s.state === 'in_progress')
  if (!open) return ''
  return `${STEP_META[open.key].waiting}${open.gap_days != null ? ` · ${dayCount(open.gap_days)}` : ''}`
}

/** The accessible name: every step, then each lane. */
export function summary(record, today) {
  if (record.journey.steps[0].state !== 'done') return story(record, today)
  const parts = mainSteps(record.journey.steps).map((s) => `${s.name} ${s.sub}`)
  lanes(record, today).forEach((l) => parts.push(`${l.label} ${l.started ? `${l.count} approved` : 'not started'}`))
  return parts.join('; ')
}
