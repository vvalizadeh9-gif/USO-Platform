/**
 * The journey of a site as plain data (UEP-52, UEP-81): four steps, then two
 * lines, ICT and CRA, which answer on their own and are never one joined step.
 */
import { formatGregorian } from '../../lib/dates'
import { tehranTodayIso } from '../../lib/dtDate'
import { AUTHORITIES, plural, stageName, stageOf, stageStory } from './explorerModel'
import { describe } from './historyModel'

const PATH = [
  { key: 'on_air', name: 'On air', icon: 'site' },
  { key: 'health_check', name: 'Health check', icon: 'health-check' },
  { key: 'assigned', name: 'Assigned', icon: 'dt-assign' },
  { key: 'dt_done', name: 'Drive test', icon: 'drive-test' },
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

const DAY = 86400000
const isoDay = (when) => (when ? String(when).slice(0, 10) : null)
const daysTo = (from, to) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY))

/** A line of steps after `start`: each one's state, and the days since the
 * step before it: until it was done, or until today while it is open. A step
 * passed without a date does not count, so the next is measured from before. */
function aged(steps, start, today) {
  let last = start
  let open = Boolean(start)
  return steps.map((step, i) => {
    const passed = !step.done && steps.slice(i + 1).some((s) => s.done)
    const state = step.done ? 'done' : passed ? 'passed' : open ? 'in_progress' : 'upcoming'
    const until = step.done ? step.date : state === 'in_progress' ? today : null
    const days = last && until ? daysTo(last, until) : null
    if (state === 'in_progress') open = false
    if (step.done && step.date) last = step.date
    const line = { done: step.date ? formatGregorian(step.date) : 'No date', passed: 'Not in UEP', in_progress: 'Now', upcoming: 'Not yet' }[state]
    return { ...step, state, days, line: state === 'upcoming' && !step.some ? line : step.text ?? line }
  })
}

const lastDecision = (villages, key) => villages.map((v) => isoDay(v[key].decided_date)).filter(Boolean).sort().at(-1) ?? null

/**
 * The whole way of a site: the steps of UEP, then its submission (UEP to ICT
 * HQ; from there ICT provinces, and CRA HQ and its regions), then the result
 * of each office. `main` ends at ICT HQ; `ict` and `cra` go on from it side by
 * side, each with its own days.
 */
export function siteFlow(record, today = tehranTodayIso()) {
  const { journey, villages } = record
  const steps = pathSteps(journey.steps)
  const sentStep = journey.steps.find((s) => s.key === 'sent_to_ict')
  const send = journey.sent_to_ict?.at(-1)
  const tested = journey.steps.find((s) => s.key === 'dt_done')
  const main = steps.map((step) => {
    const raw = journey.steps.find((s) => s.key === step.key)
    return { ...step, days: raw.gap_days }
  })
  const from = tested.state === 'done' ? isoDay(tested.date) : null
  const results = Object.fromEntries(lanes(record).map((lane) => [lane.key, {
    key: `${lane.key}_result`, name: `${lane.name} result`, icon: lane.key, done: lane.state === 'done',
    date: lane.state === 'done' ? lastDecision(villages, lane.key) : null, text: lane.text, some: lane.blocks.includes('approved'), answers: lane.blocks,
  }]))
  const letter = (kind, key, name) => ({ key, name, icon: 'submissions', isLetter: true, done: Boolean(send?.[kind]?.date), date: isoDay(send?.[kind]?.date), no: send?.[kind]?.no, file: send?.[kind]?.file_id })
  const hq = { key: 'ict_hq', name: 'ICT HQ', icon: 'submissions', isLetter: true, done: Boolean(send) || sentStep.state === 'done', date: isoDay(send?.sent_at), no: send?.mtn?.no, file: send?.mtn?.file_id }
  const ict = aged([hq, letter('ict', 'ict_provinces', 'ICT provinces'), results.ict], from, today)
  const cra = aged([hq, letter('ict', 'cra_hq', 'CRA HQ'), letter('cra', 'cra_regions', 'CRA regions'), results.cra], from, today)
  const after = (list, first) => list.forEach((step, i) => { step.after = i ? list[i - 1].name : first })
  after(main)
  after(ict, 'Drive test')
  after(cra, 'Drive test')
  return { main: [...main, ict[0]], ict: ict.slice(1), cra: cra.slice(1), batch: send?.batch_number ?? null, isSent: hq.done }
}

const count = (answers, status) => answers.filter((a) => a === status).length

/** The chosen step in one line: how long it took, or who still waits. */
export function stepStory({ state, days, after, answers }) {
  if (state === 'upcoming') return after ? `Starts after ${after}` : 'Not yet'
  const parts = []
  if (answers) {
    const [good, bad] = [count(answers, 'approved'), count(answers, 'rejected')]
    parts.push([good && `${good} approved`, bad && `${bad} rejected`, answers.length > good + bad && `${answers.length - good - bad} waiting`].filter(Boolean).join(', '))
  }
  if (days != null) parts.push(`${plural(days, 'day')} ${state === 'done' ? 'after' : 'since'} ${after}`)
  return parts.join(', ')
}

/** Which actions of the history belong to a step. */
const OF_STEP = {
  on_air: (e) => e.block === 'start',
  health_check: (e) => e.block === 'health_check',
  assigned: (e) => e.event === 'test_assigned',
  dt_done: (e) => e.block === 'drive_test' && e.event !== 'test_assigned',
  ict_hq: (e) => e.event === 'sent_to_ict' || e.event === 'sent_outside',
  ict_result: (e) => e.block === 'acceptance' && e.authority === 'ICT',
  cra_result: (e) => e.block === 'acceptance' && e.authority === 'CRA',
}

/** Who did what in a step, oldest first. A letter between two offices has no
 * line in the history: its own number and date are the action. */
export function stepActions(step, events) {
  const own = events.filter(OF_STEP[step.key] ?? (() => false)).map((e) => ({ ...describe(e), at: e.at, villages: e.villages.length }))
  const letter = step.isLetter && step.state === 'done' ? { icon: 'letter', tone: '', text: step.no ? `Letter ${step.no}` : 'Letter sent, no number yet', at: step.date, by: '', file: step.file, villages: 0 } : null
  return letter ? [...own, letter] : own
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
