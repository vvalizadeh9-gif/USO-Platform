import { describe, expect, it } from 'vitest'
import { record, side, village } from './fixtures'
import { lanes, pathSteps, story } from './journeyModel'

const step = (key, state, date = null, gap = null) => ({ key, state, date, gap_days: gap })
const steps = [
  step('on_air', 'done', '2026-09-02'), step('health_check', 'done', '2026-09-09', 7), step('assigned', 'in_progress', null, 3),
  step('dt_done', 'upcoming'), step('sent_to_ict', 'upcoming'), step('acceptance', 'upcoming'),
]
const sites = (ict, cra) => ({ acceptance_started: true, villages: ict.map((s, i) => village(`V${i}`, side(s), side(cra[i]))) })

describe('the path', () => {
  it('lays out four steps with the days on the way to the next one', () => {
    expect(pathSteps(steps).map((s) => [s.name, s.line, s.gap])).toEqual([
      ['On air', '2 Sept 2026', '7 days'], ['Health check', '9 Sept 2026', '3 days'], ['Assignment', 'Now', null], ['Drive test', 'Not yet', null],
    ])
  })
})

describe('the ICT and CRA lines', () => {
  it.each([
    ['both waiting', ['pending'], ['pending'], ['0 of 1 approved', '0 of 1 approved']],
    ['only ICT finished', ['approved', 'approved'], ['approved', 'rejected'], ['All approved', '1 of 2 approved']],
    ['only CRA finished', ['rejected', 'approved'], ['approved', 'approved'], ['1 of 2 approved', 'All approved']],
    ['both finished', ['approved'], ['approved'], ['All approved', 'All approved']],
  ])('are always two: %s', (_name, ict, cra, texts) => {
    const out = lanes(sites(ict, cra))
    expect(out.map((l) => l.key)).toEqual(['ict', 'cra'])
    expect(out.map((l) => l.text)).toEqual(texts)
  })

  it('has one block per village, answers first', () => {
    expect(lanes(sites(['pending', 'rejected', 'approved'], ['pending', 'pending', 'pending']))[0].blocks).toEqual(['approved', 'rejected', 'pending'])
  })

  it('has not started before the drive test', () => {
    expect(lanes({ ...sites(['pending'], ['pending']), acceptance_started: false }).map((l) => [l.text, l.state])).toEqual([['Not yet', 'upcoming'], ['Not yet', 'upcoming']])
  })
})

describe('the sentence', () => {
  it('says who the site waits for, and for how long', () => {
    const at = (key, state = 'in_progress') => record({ status: { step: key, state, late_days: 0 } })
    expect(story(at('sent_to_ict'))).toBe('Waiting to be sent to ICT, 14 days')
    expect(story(at('acceptance'))).toBe('Waiting for CRA on 2 of 3 villages, 14 days')
    expect(story(at('acceptance', 'done'))).toBe('Every village is approved by ICT and CRA')
  })
})
