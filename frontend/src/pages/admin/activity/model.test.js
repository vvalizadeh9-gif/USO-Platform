import { describe, expect, it } from 'vitest'
import { cellLevel, customRangeError, rangeQuery, selectedCell, sinceText } from './model'

describe('user activity model', () => {
  it('checks a custom range: both days, in order, not after today, at most 92 days', () => {
    expect(customRangeError('', '2026-12-01', '2026-12-11')).toBe('Pick both days.')
    expect(customRangeError('2026-12-05', '2026-12-01', '2026-12-11')).toMatch(/on or before/)
    expect(customRangeError('2026-12-01', '2026-12-12', '2026-12-11')).toMatch(/after today/)
    expect(customRangeError('2026-09-01', '2026-12-02', '2026-12-11')).toBe('At most 92 days.')
    expect(customRangeError('2026-09-02', '2026-12-02', '2026-12-11')).toBeNull()
  })

  it('asks for the range it shows', () => {
    expect(rangeQuery({ range: '30' })).toEqual({ range: '30' })
    expect(rangeQuery({ range: 'custom', from: 'a', to: 'b', role: 'PM' })).toEqual({ range: 'custom', from: 'a', to: 'b', role: 'PM' })
    expect(rangeQuery({ range: 'nonsense' })).toEqual({ range: '7' })
  })

  it('tints a cell in five steps, a busy-enough day never blank', () => {
    expect(cellLevel(0, 40)).toBe(0)
    expect(cellLevel(1, 40)).toBe(1)
    expect(cellLevel(40, 40)).toBe(5)
  })

  it('finds the clicked cell, or none once the range moves past it', () => {
    const data = { rows: [{ user_id: 2, cells: [0, 7] }], days: [{ date: '2026-12-10' }, { date: '2026-12-11' }] }
    expect(selectedCell(data, { user: 2, day: '2026-12-11' }).count).toBe(7)
    expect(selectedCell(data, { user: 2, day: '2026-11-01' })).toBeNull()
    expect(sinceText(null)).toBe('never signed in')
    expect(sinceText(1)).toBe('last signed in 1 day ago')
  })
})
