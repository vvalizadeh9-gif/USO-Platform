import { describe as group, expect, it } from 'vitest'
import { EVENTS } from './fixtures'
import { blocksOf, describe, ofVillage } from './historyModel'

group('the history in words', () => {
  it('names a round only where there is a second one', () => {
    expect(blocksOf(EVENTS).map((b) => b.name)).toEqual(['Start', 'Health check, round 1', 'Health check, round 2', 'Drive test', 'ICT and CRA'])
  })

  it('keeps the lines of one village and of the whole site', () => {
    const lines = ofVillage(EVENTS, 'V10001')
    expect(lines).toHaveLength(EVENTS.length - 1)
    expect(lines.some((e) => e.event === 'rejected')).toBe(false)
  })

  it('says who did it, or that it is not recorded', () => {
    expect(describe(EVENTS[3])).toMatchObject({ tone: 'bad', text: 'Rejected: 4G not normal', by: 'Hamid Rezaei, آریا موج' })
    expect(describe(EVENTS[5]).by).toBe('Not recorded')
    expect(describe({ event: 'new_kind', user: null, company: null }).text).toBe('new kind')
  })
})
