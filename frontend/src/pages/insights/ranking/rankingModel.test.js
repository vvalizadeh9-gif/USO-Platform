import { describe, expect, it } from 'vitest'
import {
  buildBoard, drillQuery, latestMoves, leaderAnnouncement, rankPeople, rangeText, readState, rowLabel,
  writeState, zoneOf,
} from './rankingModel'
import { contractors, person, rankingPayload } from './rankingFixture'

const ict = { tech: 'ict', show: 'approved' }
const left = { tech: 'ict', show: 'remaining' }
const data = rankingPayload()

describe('order', () => {
  it('puts the most approved first and breaks ties by fully approved, then name', () => {
    const tie = [
      person('Zed', { approved: { ict: [5, 5, 5], both: [1, 1, 1] } }),
      person('Amy', { approved: { ict: [5, 5, 5] } }),
      person('Bob', { approved: { ict: [5, 5, 5] } }),
    ]
    const ranked = rankPeople(tie, 0, ict)
    expect(ranked.map((r) => r.person.name)).toEqual(['Zed', 'Amy', 'Bob'])
  })

  it('sorts Remaining fewest first, so rank 1 has the least left', () => {
    const ranked = rankPeople(contractors, 2, left)
    expect(ranked.map((r) => [r.person.name, r.value])).toEqual([
      ['Contractor D', 0], ['Contractor B', 2], ['Contractor C', 3], ['Contractor A', 9],
    ])
  })

  it('sorts Approved most first', () => {
    const ranked = rankPeople(contractors, 2, ict)
    expect(ranked[0].person.name).toBe('Contractor B')
  })
})

describe('zones', () => {
  const zones = (n) => Array.from({ length: n }, (_, i) => zoneOf(i + 1, n))
  it.each([
    [4, ['top', 'mid', 'mid', 'bottom']],
    [6, ['top', 'mid', 'mid', 'mid', 'mid', 'bottom']],
    [10, ['top', 'top', 'mid', 'mid', 'mid', 'mid', 'mid', 'mid', 'bottom', 'bottom']],
  ])('rounds the top and bottom fifth for %i people', (n, expected) => {
    expect(zones(n)).toEqual(expected)
  })

  it('gives a league of one a top zone only', () => {
    expect(zoneOf(1, 1)).toBe('top')
  })
})

describe('Move', () => {
  it('is the change in rank since the previous frame', () => {
    const before = buildBoard(data, 0, ict)
    const after = buildBoard(data, 2, ict, before)
    const rank = (board) => Object.fromEntries(board.find((g) => g.key === 'regional_manager').rows.map((r) => [r.name, r.rank]))
    // Manager 2 leads on step 1 (3 v 1) and Manager 1 on step 3 (5 v 3).
    expect(rank(before)).toEqual({ 'Manager 2': 1, 'Manager 1': 2 })
    const rows = Object.fromEntries(after.find((g) => g.key === 'regional_manager').rows.map((r) => [r.name, r]))
    expect(rows['Manager 1']).toMatchObject({ rank: 1, move: 1 })
    expect(rows['Manager 2']).toMatchObject({ rank: 2, move: -1 })
  })

  it('after the slicer changes shows who gained and who lost from it', () => {
    const before = buildBoard(data, 2, ict)
    const after = buildBoard(data, 2, left, before)
    const rows = Object.fromEntries(after.find((g) => g.key === 'contractor').rows.map((r) => [r.name, r]))
    expect(rows['Contractor D']).toMatchObject({ rank: 1, move: 3 })
    expect(rows['Contractor A']).toMatchObject({ rank: 4, move: -2 })
  })

  it('writes a line for each move and one leader line per group', () => {
    const before = buildBoard(data, 2, ict)
    const after = buildBoard(data, 2, left, before)
    const text = latestMoves(after, left).map((e) => e.text)
    expect(text).toContain('Contractor D climbs to #1')
    expect(text).toContain('Contractor A slips to #4')
    expect(text.filter((t) => t.includes(' leads '))).toHaveLength(3)
    expect(text).toContain('Contractor D leads contractors on remaining ICT')
  })

  it('announces only a changed leader', () => {
    const before = buildBoard(data, 2, ict)
    const after = buildBoard(data, 2, left, before)
    expect(leaderAnnouncement(after, before)).toBe('Contractor D now leads contractors.')
    expect(leaderAnnouncement(before, before)).toBe('')
  })
})

describe('words', () => {
  it('reads a row as one number', () => {
    const row = { rank: 2, name: 'Contractor B', value: 1302, move: 1 }
    expect(rowLabel(row)).toBe('Rank 2, Contractor B, 1,302 villages, up 1')
  })

  it('names a date range, with the year on both ends only when it differs', () => {
    expect(rangeText('2026-10-08', '2026-12-06')).toBe('8 Oct – 6 Dec 2026')
    expect(rangeText('2025-12-20', '2026-01-03')).toBe('20 Dec 2025 – 3 Jan 2026')
  })
})

describe('URL state', () => {
  it('round-trips the slicers, period and step', () => {
    const state = { tech: 'ict', show: 'remaining', from: '2026-10-01', to: '2026-11-01', step: 3 }
    expect(readState(writeState(state))).toEqual(state)
  })

  it('leaves the defaults out of the URL', () => {
    const plain = { tech: 'both', show: 'approved', from: null, to: null, step: null }
    expect(writeState(plain).toString()).toBe('')
    expect(readState(new URLSearchParams('mode=points&tech=x&from=bad&step=-1'))).toEqual(plain)
  })

  it('asks the drill for exactly what the row counted', () => {
    const ctx = { tech: 'cra', show: 'remaining' }
    expect(drillQuery({ group: 'contractor', person: 'A', step: 2, ctx, from: null, to: null })).toEqual({
      group: 'contractor', person: 'A', step: 2, mode: 'approvals', tech: 'cra', show: 'remaining',
    })
  })
})
