import { describe, expect, it } from 'vitest'
import { partsText, rankPeople, readState, writeState } from './scoreModel'

const NOW = { year: 1405, month: 9 }
const people = [
  { name: 'Amir', qty: 18, score: 87.7, parts: { plan: 36, completion: 33.7, quality: 18 } },
  { name: 'Zohreh', qty: 126, score: 89.0, parts: { plan: 40, completion: 31, quality: 18 } },
  { name: 'Sara', qty: 40, score: 60, parts: {} },
]

describe('ranking score model (UEP-70)', () => {
  it('ranks by score or by qty and marks the last place', () => {
    expect(rankPeople(people, 'score').map((p) => p.name)).toEqual(['Zohreh', 'Amir', 'Sara'])
    const byQty = rankPeople(people, 'qty')
    expect(byQty.map((p) => p.name)).toEqual(['Zohreh', 'Sara', 'Amir'])
    expect(byQty.at(-1).last).toBe(true)
    expect(byQty[0].last).toBe(false)
  })
  it('keeps defaults out of the URL and falls back on bad values', () => {
    expect(writeState(readState(new URLSearchParams(), NOW), NOW).toString()).toBe('')
    const s = readState(new URLSearchParams('tech=x&by=qty&month=0'), NOW)
    expect(s).toMatchObject({ tech: 'both', by: 'qty', month: 0 })
    expect(writeState(s, NOW).toString()).toBe('by=qty&month=0')
  })
  it('names the score parts', () => {
    expect(partsText(people[0])).toBe('Plan 36 of 40, Completion 33.7 of 40, Quality 18 of 20')
  })
})
