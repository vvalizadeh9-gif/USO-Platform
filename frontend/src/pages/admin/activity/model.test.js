import { describe, expect, it } from 'vitest'
import { groupsOf, isQuiet, levelOf, ordered, peopleOf, readView, roleText, sinceText, summaryParams, writeView } from './model'

const read = (text) => readView(new URLSearchParams(text))
const row = (name, role, cells, signins, ago) => ({ user_id: name, name, role, cells, signins, ago, last_seen: '2026-12-02T14:52:00+03:30' })

describe('the address', () => {
  it('opens on 30 days, everybody, the quietest first', () => {
    expect(read('')).toEqual({ range: '30', from: null, to: null, group: 'all', order: 'quiet', who: null, day: null })
    expect(writeView(read('')).toString()).toBe('')
  })
  it('reads back what it wrote', () => {
    const text = 'range=custom&from=2026-11-01&to=2026-11-20&group=manager&order=busy&who=7&day=2026-11-12'
    expect(writeView(read(text)).toString()).toBe(text)
    expect(summaryParams(read(text))).toEqual({ range: 'custom', from: '2026-11-01', to: '2026-11-20' })
  })
  it.each(['range=custom', 'range=custom&from=2026-11-20&to=2026-11-01', 'range=90', 'day=2026-11-12'])('falls back on ?%s', (text) => {
    expect(writeView(read(text)).toString()).toBe('')
  })
})

it('colors a day by fixed steps, and tells a day with only a sign-in apart', () => {
  expect([[0, 0], [0, 1], [1, 1], [5, 0], [6, 1], [16, 1], [30, 1], [31, 1]].map((day) => levelOf(...day))).toEqual([0, 'in', 1, 1, 2, 3, 3, 4])
})

describe('the people', () => {
  const people = peopleOf([
    row('Busy', 'Coordinator', [4, 9], [1, 1], 0), row('Reader', 'Viewer', [0, 0], [1, 0], 1),
    row('Away', 'Contractor', [0, 0], [0, 0], 12), row('Never', 'CpgPower', [0, 0], [0, 0], null),
  ])
  it('count a sign-in as a day in UEP', () => expect(people.map((p) => p.used)).toEqual([2, 1, 0, 0]))
  it('stand quietest first, or busiest first', () => {
    expect(ordered(people, 'quiet').map((p) => p.name)).toEqual(['Never', 'Away', 'Reader', 'Busy'])
    expect(ordered(people, 'busy')[0].name).toBe('Busy')
  })
  it('are quiet after the days of the server, or when they never came', () => {
    expect(people.map((p) => isQuiet(p, 7))).toEqual([false, false, true, true])
    expect(people.map(sinceText)).toEqual(['today 14:52', 'yesterday', '12 days ago', 'never'])
  })
  it('stand in groups, and only groups with people are named', () => {
    expect(groupsOf(people).map((g) => g.label)).toEqual(['Coordinators', 'Contractors', 'PM and viewers', 'Fix teams'])
    expect(roleText({ role: 'PM' })).toBe('PM')
  })
})
