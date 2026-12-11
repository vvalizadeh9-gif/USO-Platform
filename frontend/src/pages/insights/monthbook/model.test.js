import { describe, expect, it } from 'vitest'
import { deliveredRows, fmtChange, fmtGap, lockNote, selectMonth, stripBars, tilesWith } from './model'

describe('month book model', () => {
  it('sizes the strip bars by the tallest month of the measure', () => {
    const bars = stripBars([{ key: 'a', flow: { ict_approved: 50 } }, { key: 'b', flow: { ict_approved: 100 } }, { key: 'c', flow: {} }], 'ict_approved')
    expect(bars.map((b) => b.height)).toEqual([50, 100, 0])
  })

  it('opens a month on click and compares on shift-click', () => {
    let s = selectMonth({ month: null, compare: null }, '1405-07', false)
    expect(s).toEqual({ month: '1405-07', compare: null })
    s = selectMonth(s, '1405-06', true)
    expect(s).toEqual({ month: '1405-07', compare: '1405-06' })
    expect(selectMonth(s, '1405-06', true)).toEqual({ month: '1405-07', compare: null })
    expect(selectMonth(s, '1405-03', false)).toEqual({ month: '1405-03', compare: null })
  })

  it('words the lock line for frozen, rebuilt and open months', () => {
    const month = { label: 'Aban 1405', last_day: '2026-11-21' }
    expect(lockNote({ month, frozen: true })).toBe('Frozen at the end of Aban 1405, 23:59 Tehran time. Never recalculated.')
    expect(lockNote({ month, frozen: true, backfilled: true, frozen_at: '2026-12-11T10:00:00Z' })).toMatch(/^Rebuilt on /)
    expect(lockNote({ month, open: true })).toMatch(/^Open: freezes on .* at 23:59 Tehran time$/)
  })

  it('shows change against the compared month', () => {
    const view = { tiles: [{ key: 'ict_approved', value: 120 }], delivered: [{ name: 'RP', points: 30 }, { name: 'New', points: 5 }] }
    const other = { tiles: [{ key: 'ict_approved', value: 100 }], delivered: [{ name: 'RP', points: 20 }] }
    expect(tilesWith(view, other)[0].change).toBe('+20')
    expect(tilesWith(view, null)[0].change).toBeNull()
    expect(deliveredRows(view, other).map((r) => r.pointsThen)).toEqual([20, 0])
    expect(fmtChange(5, 9)).toBe('−4')
    expect(fmtGap(-120)).toBe('−120 vs PIP')
    expect(fmtGap(null)).toBeNull()
  })
})
