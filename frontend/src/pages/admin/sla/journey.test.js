import { describe, expect, it } from 'vitest'
import { isRepair, layOut, monthOf, rowsOf, spanOf, weeksFor } from './journey'

const policy = (step_key, area, days, label = step_key) => ({ step_key, area, days, label, meta: 'Owner · from → to' })
const POLICIES = [
  policy('hc_assign', 'health_check', 2), policy('hc_check', 'health_check', 3), policy('remediation:4', 'remediation', 7, 'Temp Power'),
  policy('dt_assign', 'drive_test', 1), policy('dt_test', 'drive_test', 4), policy('mojri_follow_up', 'drive_test', 30),
  policy('ict_file', 'acceptance', 5), policy('ict_reply', 'acceptance', 10), policy('cra_file', 'acceptance', 5), policy('cra_reply', 'acceptance', 20), policy('refile', 'acceptance', 2),
  policy('pip_share', 'monthly_plan', 5), policy('pip_answer', 'monthly_plan', 2),
]
const rows = rowsOf(POLICIES)
const from = (steps, id) => steps.find((s) => s.id === id)?.from

describe('the steps', () => {
  it('are every policy the server has, also one this page does not know', () => {
    expect(rows).toHaveLength(POLICIES.length)
    const [added] = rowsOf([policy('new_step', 'drive_test', 3, 'A new step')])
    expect(added).toMatchObject({ stage: 'dt', lane: 'watch', name: 'A new step', who: 'Owner', days: 3 })
  })

  it('call a repair by its problem', () => {
    expect(rows.find((r) => isRepair(r.id))).toMatchObject({ name: 'Repair: Temp Power', lane: 'extra', days: 7 })
  })
})

describe('the journey of a site', () => {
  it('puts the steps one after another, ICT and CRA side by side, and counts the longer one', () => {
    const { steps, total } = layOut(rows)
    expect(from(steps, 'hc_check')).toBe(2)
    expect(from(steps, 'dt_assign')).toBe(5)
    expect(from(steps, 'ict_file')).toBe(10)
    expect(from(steps, 'cra_file')).toBe(10)
    expect(total).toBe(35)
    expect(from(steps, 'mojri_follow_up')).toBeUndefined()
  })

  it('is pushed back by a repair', () => {
    const { steps, total } = layOut(rows, ['remediation:4'])
    expect(from(steps, 'dt_assign')).toBe(12)
    expect(total).toBe(42)
  })

  it('has a second ICT decision after a rejection', () => {
    const { steps, total } = layOut(rows, ['refile'])
    expect(from(steps, 'refile')).toBe(25)
    expect(from(steps, 'reply-again')).toBe(27)
    expect(total).toBe(37)
  })
})

it('the monthly plan has its own days', () => {
  expect(spanOf(monthOf(rows))).toBe(7)
  expect(spanOf([])).toBe(0)
})
it('a scale is whole weeks with a day to spare', () => expect([6, 7, 13].map(weeksFor)).toEqual([7, 14, 14]))
