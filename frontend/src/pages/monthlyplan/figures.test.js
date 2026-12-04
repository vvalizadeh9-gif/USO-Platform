// The arithmetic the PIP screen does for itself.
//
// Small, and worth pinning: one decides where the chart's scale ends, one how
// the pace reads, and one decides whether a month reads as a failure or as a month nobody
// set a target for.
import { describe, expect, it } from 'vitest'
import { chartMax, paceText, sharePercent } from './figures'

describe('chartMax', () => {
  it('rounds up to the next 10, so half of it is whole', () => {
    expect([1, 10, 11, 38, 101, 999].map(chartMax)).toEqual([10, 10, 20, 40, 110, 1000])
  })

  it('gives an empty month an axis rather than dividing by zero', () => {
    expect(chartMax(0)).toBe(10)
  })
})

describe('paceText', () => {
  it('says how far the running month is from the calendar', () => {
    expect(paceText({ pip: 38, delivered: 24, pace_pct: 81 })).toBe('7 behind pace')
    expect(paceText({ pip: 20, delivered: 11, pace_pct: 50 })).toBe('1 ahead of pace')
    expect(paceText({ pip: 20, delivered: 10, pace_pct: 50 })).toBe('on pace')
  })

  it('says nothing without a PIP, or once the month is over', () => {
    expect(paceText({ pip: null, delivered: 3, pace_pct: 50 })).toBeNull()
    expect(paceText({ pip: 10, delivered: 3, pace_pct: 100 })).toBeNull()
  })
})

describe('sharePercent', () => {
  it('is null when there is no PIP to be a share of', () => {
    // Not 0%: a contractor with no approved plan has not achieved none of it.
    expect(sharePercent(0, null)).toBeNull()
    expect(sharePercent(12, 0)).toBeNull()
  })

  it('goes past 100 for a month that beat its target', () => {
    expect(sharePercent(45, 38)).toBe(118)
  })

  it('rounds to whole percentage points', () => {
    expect(sharePercent(24, 38)).toBe(63)
    expect(sharePercent(22, 50)).toBe(44)
  })
})
