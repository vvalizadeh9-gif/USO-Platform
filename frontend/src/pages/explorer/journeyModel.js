/**
 * The journey of a site as plain data (UEP-52, UEP-81): four steps, then two
 * lines, ICT and CRA, which answer on their own and are never one joined step.
 */
import { formatGregorian } from '../../lib/dates'
import { AUTHORITIES, plural, stageName, stageOf, stageStory } from './explorerModel'

const PATH = [
  { key: 'on_air', name: 'On air', icon: 'mast' },
  { key: 'health_check', name: 'Health check', icon: 'tools' },
  { key: 'assigned', name: 'Assigned', icon: 'assign' },
  { key: 'dt_done', name: 'Drive test', icon: 'car' },
]
const LINE = { done: (step) => formatGregorian(step.date) ?? 'No date', in_progress: () => 'Now', upcoming: () => 'Not yet' }

/** The four steps. `gap` is the days on the way to the next one; the way out
 * of the last finished step is still open, so it counts up to today. */
export function pathSteps(steps) {
  return PATH.map(({ key, name, icon }) => {
    const at = steps.findIndex((s) => s.key === key)
    const step = steps[at]
    const gap = step.state === 'done' ? steps[at + 1]?.gap_days : null
    return {
      key, icon, state: step.state,
      name: step.state === 'in_progress' ? stageName(key) : name,
      line: LINE[step.state](step),
      gap: gap == null ? null : plural(gap, 'day'),
    }
  })
}

const BLOCK_ORDER = ['approved', 'rejected', 'pending']

/** The ICT and CRA lines: the count, and one block per village. */
export function lanes({ villages, acceptance_started: started }) {
  return AUTHORITIES.map((key) => {
    const answers = started ? villages.map((v) => v[key].status) : villages.map(() => 'pending')
    const approved = answers.filter((a) => a === 'approved').length
    const all = started && villages.length > 0 && approved === villages.length
    return {
      key,
      name: key.toUpperCase(),
      state: all ? 'done' : started ? 'in_progress' : 'upcoming',
      text: !started ? 'Not yet' : all ? 'All approved' : `${approved} of ${villages.length} approved`,
      blocks: BLOCK_ORDER.flatMap((status) => answers.filter((a) => a === status)),
    }
  })
}

/** One sentence: where the site is and who it waits for. */
export function story(record) {
  const stage = stageOf(record.status)
  const waiting = record.journey.aging.oldest_pending
  if (stage === 'acceptance' && waiting) {
    return `Waiting for ${waiting.authority} on ${waiting.villages} of ${plural(record.villages.length, 'village')}, ${plural(waiting.days, 'day')}`
  }
  const days = record.journey.steps.find((s) => s.state === 'in_progress')?.gap_days
  return `${stageStory(stage)}${days == null || stage === 'done' ? '' : `, ${plural(days, 'day')}`}`
}
