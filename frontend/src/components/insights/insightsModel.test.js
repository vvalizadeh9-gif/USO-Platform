import { describe, expect, it } from 'vitest'
import { bandShares, fmtDays, gapPts, isLate } from './insightsModel'

describe('Insights display rules', () => {
  it('gives each age band its share, adding to the total', () => {
    const parts = bandShares([{ key: 'lt_1m', count: 1 }, { key: 'm1_3', count: 3 }])
    expect(parts.map((p) => p.pct)).toEqual([25, 75])
    expect(bandShares([{ key: 'a', count: 0 }])[0].pct).toBe(0)
  })

  it('writes the gap to national in whole points', () => {
    expect(gapPts(64.4, 60)).toBe(4)
    expect(gapPts(50, 64.6)).toBe(-15)
    expect(gapPts(null, 60)).toBeNull()
  })

  it('reds an oldest wait over 180 days, and has no age without a date', () => {
    expect([isLate(180), isLate(181), isLate(null)]).toEqual([false, true, false])
    expect(fmtDays(null)).toBe('—')
    expect(fmtDays(1200)).toBe('1,200 d')
  })
})
