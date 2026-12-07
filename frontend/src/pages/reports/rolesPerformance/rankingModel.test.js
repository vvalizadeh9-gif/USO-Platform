import { describe, expect, it } from 'vitest'
import {
  buildBoard, drillQuery, flipTiles, leaderAnnouncement, pointsAt, rankPeople, rangeText, readState, rowLabel,
  tickerEvents, tileWidth, writeState, zoneOf,
} from './rankingModel'
import { RULES, contractors, person, rankingPayload } from './rankingFixture'

const points = { mode: 'points', tech: 'both', show: 'approved', rules: RULES }
const data = rankingPayload()

describe('points', () => {
  it('sum the switched-on items, count times points', () => {
    const [a] = contractors
    // step 3: dt 20 + ict 1 x 2 + both 1 x 5 (cra, ot, rej are zero)
    expect(pointsAt(a, 2, RULES)).toBe(20 + 2 + 5)
  })

  it('recompute when the rules change', () => {
    const [a] = contractors
    const doubled = RULES.map((r) => (r.item_key === 'dt' ? { ...r, points: 2 } : r))
    const off = RULES.map((r) => (r.item_key === 'both' ? { ...r, enabled: false } : r))
    expect(pointsAt(a, 2, doubled)).toBe(40 + 2 + 5)
    expect(pointsAt(a, 2, off)).toBe(20 + 2)
  })

  it('count a rejection against the person', () => {
    expect(pointsAt(contractors[2], 2, RULES)).toBe(3 - 4)
  })
})

describe('order', () => {
  it('puts the most points first and breaks ties by fully approved, then name', () => {
    const tie = [
      person('Zed', { counts: { dt: [5, 5, 5] }, approved: { both: [1, 1, 1] } }),
      person('Amy', { counts: { dt: [5, 5, 5] } }),
      person('Bob', { counts: { dt: [5, 5, 5] } }),
    ]
    const ranked = rankPeople(tie, 0, { ...points, rules: [{ item_key: 'dt', points: 1, enabled: true }] })
    expect(ranked.map((r) => r.person.name)).toEqual(['Zed', 'Amy', 'Bob'])
  })

  it('sorts Remaining fewest first, so rank 1 has the least left', () => {
    const ranked = rankPeople(contractors, 2, { mode: 'approvals', tech: 'ict', show: 'remaining', rules: RULES })
    expect(ranked.map((r) => [r.person.name, r.value])).toEqual([
      ['Contractor D', 0], ['Contractor B', 2], ['Contractor C', 3], ['Contractor A', 9],
    ])
  })

  it('sorts Approved most first', () => {
    const ranked = rankPeople(contractors, 2, { mode: 'approvals', tech: 'ict', show: 'approved', rules: RULES })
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
    const before = buildBoard(data, 0, points)
    const after = buildBoard(data, 2, points, before)
    const rank = (board) => Object.fromEntries(board.find((g) => g.key === 'regional_manager').rows.map((r) => [r.name, r.rank]))
    // Manager 2 leads on step 1 (3 v 1) and Manager 1 on step 3 (5 v 3).
    expect(rank(before)).toEqual({ 'Manager 2': 1, 'Manager 1': 2 })
    const rows = Object.fromEntries(after.find((g) => g.key === 'regional_manager').rows.map((r) => [r.name, r]))
    expect(rows['Manager 1']).toMatchObject({ rank: 1, move: 1 })
    expect(rows['Manager 2']).toMatchObject({ rank: 2, move: -1 })
  })

  it('after a points edit shows who gained and who lost from it', () => {
    const before = buildBoard(data, 2, points)
    // ICT worth 10: B (ict 6) overtakes A (ict 1).
    const edited = RULES.map((r) => (r.item_key === 'ict' ? { ...r, points: 10 } : r))
    const after = buildBoard(data, 2, { ...points, rules: edited }, before)
    const rows = Object.fromEntries(after.find((g) => g.key === 'contractor').rows.map((r) => [r.name, r]))
    expect(rows['Contractor B']).toMatchObject({ rank: 1, move: 1 })
    expect(rows['Contractor A']).toMatchObject({ rank: 2, move: -1 })
  })

  it('writes ticker lines for the moves and one leader line per group', () => {
    const before = buildBoard(data, 2, points)
    const edited = RULES.map((r) => (r.item_key === 'ict' ? { ...r, points: 10 } : r))
    const after = buildBoard(data, 2, { ...points, rules: edited }, before)
    const text = tickerEvents(after, points).map((e) => e.text)
    expect(text).toContain('Contractor B climbs to #1')
    expect(text).toContain('Contractor A slips to #2')
    expect(text.filter((t) => t.includes(' leads '))).toHaveLength(3)
    expect(text).toContain('Contractor B leads contractors on points')
  })

  it('announces only a changed leader', () => {
    const before = buildBoard(data, 2, points)
    const edited = RULES.map((r) => (r.item_key === 'ict' ? { ...r, points: 10 } : r))
    const after = buildBoard(data, 2, { ...points, rules: edited }, before)
    expect(leaderAnnouncement(after, before)).toBe('Contractor B now leads contractors.')
    expect(leaderAnnouncement(before, before)).toBe('')
  })
})

describe('flip tiles', () => {
  it('flips only the tiles whose digit changed, right-aligned with blanks', () => {
    expect(flipTiles(1302, 1292, 5)).toEqual([
      { char: '', flip: false }, { char: '1', flip: false }, { char: '3', flip: true },
      { char: '0', flip: true }, { char: '2', flip: false },
    ])
  })

  it('does not flip when nothing changed, or on the first frame', () => {
    expect(flipTiles(7, 7, 2).some((t) => t.flip)).toBe(false)
    expect(flipTiles(7, undefined, 2).some((t) => t.flip)).toBe(false)
  })

  it('gives every row the width of the widest value', () => {
    expect(tileWidth([5, 1302, -12])).toBe(4)
    expect(tileWidth([5])).toBe(2)
  })
})

describe('words', () => {
  it('reads a row as one number', () => {
    const row = { rank: 2, name: 'Contractor B', value: 1302, move: 1 }
    expect(rowLabel(row, points)).toBe('Rank 2, Contractor B, 1,302 points, up 1')
  })

  it('names a date range, with the year on both ends only when it differs', () => {
    expect(rangeText('2026-10-08', '2026-12-06')).toBe('8 Oct – 6 Dec 2026')
    expect(rangeText('2025-12-20', '2026-01-03')).toBe('20 Dec 2025 – 3 Jan 2026')
  })
})

describe('URL state', () => {
  it('round-trips the mode, slicers, period and step', () => {
    const state = { mode: 'approvals', tech: 'ict', show: 'remaining', from: '2026-10-01', to: '2026-11-01', step: 3 }
    expect(readState(writeState(state))).toEqual(state)
  })

  it('leaves the defaults out of the URL', () => {
    const plain = { mode: 'points', tech: 'both', show: 'approved', from: null, to: null, step: null }
    expect(writeState(plain).toString()).toBe('')
    expect(readState(new URLSearchParams('mode=nope&tech=x&from=bad&step=-1'))).toEqual(plain)
  })

  it('asks the drill for exactly what the row counted', () => {
    const ctx = { mode: 'approvals', tech: 'cra', show: 'remaining', rules: RULES }
    expect(drillQuery({ group: 'contractor', person: 'A', step: 2, ctx, from: null, to: null })).toEqual({
      group: 'contractor', person: 'A', step: 2, mode: 'approvals', tech: 'cra', show: 'remaining',
    })
  })
})
