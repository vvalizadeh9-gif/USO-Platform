import { describe, expect, it } from 'vitest'
import { daysSince, lanes, mainSteps } from './journeyModel'

const steps = [
  { key: 'on_air', state: 'done', date: '2026-09-02', gap_days: null },
  { key: 'health_check', state: 'done', date: '2026-09-09', gap_days: 7 },
  { key: 'assigned', state: 'in_progress', date: null, gap_days: 3 },
  { key: 'dt_done', state: 'upcoming', date: null, gap_days: null },
  { key: 'sent_to_ict', state: 'upcoming', date: null, gap_days: null },
  { key: 'acceptance', state: 'upcoming', date: null, gap_days: null },
]

describe('journeyModel', () => {
  it('lays out four steps with the days between them, whatever the days are', () => {
    const out = mainSteps([{ ...steps[0] }, { ...steps[1], gap_days: 2224 }, steps[2], steps[3], steps[4], steps[5]])
    expect(out.map((s) => s.name)).toEqual(['On air', 'Health check', 'Assigned', 'Drive test'])
    expect(out.map((s) => s.gap)).toEqual([null, '2224 d', '3 d', null])
    expect(out[2].sub).toBe('3 d so far')
    expect(out[3].sub).toBe('Not yet')
  })

  it('shows both lanes as not started before acceptance', () => {
    const out = lanes({ acceptance_started: false, journey: { steps, lanes: {}, aging: {} } })
    expect(out.map((l) => [l.label, l.count, l.note, l.share])).toEqual([['ICT', '—', 'after drive test', 0], ['CRA', '—', 'after drive test', 0]])
  })

  it('counts each lane on its own and marks a finished one', () => {
    const out = lanes({
      acceptance_started: true,
      general: { dt_date: '2026-11-30' },
      journey: { steps, lanes: { ict: { approved: 3, total: 3, done_on: '2026-12-10' }, cra: { approved: 2, total: 3, done_on: null } }, aging: { oldest_pending: { authority: 'CRA', days: 6, villages: 1 } } },
    })
    expect(out[0]).toMatchObject({ count: '3 of 3', all: true, share: 1 })
    expect(out[0].note).toMatch(/^All approved · .* · 10 d$/)
    expect(out[1]).toMatchObject({ count: '2 of 3', all: false, line: 'Waiting 6 d' })
  })

  it('counts whole days and refuses a date in the future', () => {
    expect(daysSince('2026-12-01', '2026-12-14')).toBe(13)
    expect(daysSince('2026-12-20', '2026-12-14')).toBeNull()
    expect(daysSince(null, '2026-12-14')).toBeNull()
  })
})
