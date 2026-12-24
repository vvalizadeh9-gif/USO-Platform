import { describe, expect, it } from 'vitest'
import { cellOf, statusIn, stepOf, stepsOf } from './steps'

const ticket = (queue_key, count = 3, over = {}) => ({
  queue_key, count, short_label: queue_key, holder: 'self', unit: 'sites', late: 0, due_soon: 0, on_time: count, no_date: 0, ...over,
})
/** Every queue of GET /me/home, as services/action_queues groups them. */
const GROUPS = {
  drive_test: {
    before: ['hc_assign', 'hc_review', 'hc_reroutes', 'hc_submit', 'hc_fixes', 'dt_assign'],
    drive_test: ['dt_review', 'dt_todo', 'dt_redo', 'dt_with_contractors', 'fixes_open', 'submit_to_ict', 'ict_mojri_follow_up'],
  },
  acceptance: {
    acceptance: ['ict_pending', 'cra_pending', 'ict_to_validate', 'cra_to_validate', 'ict_case_waiting', 'cra_case_waiting',
      'case_rejected_contractor', 'case_returned', 'case_team_basket', 'acceptance_team_baskets', 'mojri_tracker'],
  },
  plans: { plans: ['plans_approve', 'pip_answer', 'plan_submit', 'cpm_changes'] },
}
const every = Object.entries(GROUPS).flatMap(([group, steps]) => Object.entries(steps).flatMap(([step, keys]) => keys.map((key) => [key, group, step])))
const home = () => ({ groups: Object.entries(GROUPS).map(([key, steps]) => ({ key, tickets: Object.values(steps).flat().map((name, i) => ticket(name, i + 1)) })) })
const total = (tickets) => tickets.reduce((sum, { count }) => sum + count, 0)

describe('the step of each queue', () => {
  it.each(every)('%s of %s is in %s', (key, group, step) => expect(stepOf(key, group)).toBe(step))

  it('leaves a queue it does not know in its own group', () => {
    expect(stepOf('something_new', 'drive_test')).toBe('drive_test')
    expect(stepOf('hc_like_but_elsewhere', 'plans')).toBe('plans')
  })
})

describe('the cards', () => {
  it('stand in the order of the work and lose nothing', () => {
    const data = home(), steps = stepsOf(data)
    expect(steps.map((step) => step.key)).toEqual(['before', 'drive_test', 'acceptance', 'plans'])
    expect(total(steps.flatMap((step) => step.tickets))).toBe(total(data.groups.flatMap((group) => group.tickets)))
  })
  it('leave out what is empty', () => {
    expect(stepsOf({ groups: [{ key: 'plans', tickets: [ticket('plan_submit', 0)] }] })).toEqual([])
    expect(stepsOf(null)).toEqual([])
  })
})

describe('what a number says', () => {
  it('names its unit, and what is late', () => {
    expect(cellOf(ticket('dt_review', 5, { late: 2, on_time: 3 }))).toMatchObject({ n: 5, isLate: true, isOthers: false })
    expect(cellOf(ticket('dt_review', 5)).spoken).toMatch(/^dt_review, 5 sites, .*open the list$/)
  })
  it('counts only the pressed status', () => {
    expect(cellOf(ticket('dt_review', 5, { late: 2, on_time: 3 }), 'late').n).toBe(2)
  })
  it('never colours the work of others as late', () => {
    expect(cellOf(ticket('ict_pending', 5, { late: 5, on_time: 0, holder: 'others' }))).toMatchObject({ isLate: false, isOthers: true })
  })
})

it('reads only a status the lists know', () => {
  expect(statusIn(new URLSearchParams('status=late'))).toBe('late')
  expect(statusIn(new URLSearchParams('status=whatever'))).toBeNull()
})
