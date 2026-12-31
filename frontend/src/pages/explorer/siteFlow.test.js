import { describe, expect, it } from 'vitest'
import { EVENTS, record, side, village } from './fixtures'
import { siteFlow, stepActions, stepStory } from './journeyModel'

const TODAY = '2026-10-30'
const sent = (over) => ({ batch_number: 39, sent_at: '2026-10-05', mtn: { no: '4839', date: '2026-10-05' }, ict: null, cra: null, ...over })
const at = (send, over = {}) => {
  const r = record({ villages: [village('V1', side('pending'), side('pending'))], ...over })
  r.journey.sent_to_ict = send ? [send] : []
  return r
}
const short = (steps) => steps.map((s) => [s.state, s.days])

describe('the submission of a site', () => {
  it('counts from the drive test while nothing is sent', () => {
    const flow = siteFlow(at(null), TODAY)
    expect(short(flow.main).at(-1)).toEqual(['in_progress', 30])
    expect(short(flow.ict)).toEqual([['upcoming', null], ['upcoming', null]])
  })
  it('counts each line on its own', () => {
    const flow = siteFlow(at(sent({ ict: { no: '9139', date: '2026-10-12' } })), TODAY)
    expect(short(flow.main).at(-1)).toEqual(['done', 5])
    expect(short(flow.ict)).toEqual([['done', 7], ['in_progress', 18]])
    expect(short(flow.cra)).toEqual([['done', 7], ['in_progress', 18], ['upcoming', null]])
  })
  it('passes a letter that never came when the result is in', () => {
    const villages = [village('V1', side('approved', { decided_date: '2026-10-20' }), side('pending'))]
    expect(short(siteFlow(at(sent(), { villages }), TODAY).ict)).toEqual([['passed', null], ['done', 15]])
  })
  it('waits with everything before the drive test is done', () => {
    const r = at(null)
    r.journey.steps = r.journey.steps.map((s, i) => (i < 3 ? s : { ...s, state: i === 3 ? 'in_progress' : 'upcoming', date: null }))
    expect(siteFlow(r, TODAY).main.at(-1)).toMatchObject({ state: 'upcoming', days: null })
  })
})

describe('the chosen step', () => {
  const flow = siteFlow(at(sent({ ict: { no: '9139', date: '2026-10-12' } })), TODAY)
  it('says how long it took, or who waits and since when', () => {
    expect(stepStory(flow.ict[0])).toBe('7 days after ICT HQ')
    expect(stepStory(flow.ict[1])).toBe('1 waiting, 18 days since ICT provinces')
    expect(stepStory(flow.cra[2])).toBe('Starts after CRA regions')
  })
  it('has every action of the history in one step, and the letters', () => {
    const steps = [...flow.main, ...flow.ict, ...flow.cra]
    const all = steps.flatMap((s) => stepActions(s, EVENTS))
    expect(all.filter((a) => a.icon !== 'letter')).toHaveLength(EVENTS.length)
    expect(stepActions(flow.ict[0], EVENTS)).toMatchObject([{ text: 'Letter 9139', at: '2026-10-12' }])
  })
})
