import { describe, expect, it } from 'vitest'
import { gapPts } from './insightsModel'

describe('Insights display rules', () => {
  it('writes the gap to national in whole points', () => {
    expect(gapPts(64.4, 60)).toBe(4)
    expect(gapPts(50, 64.6)).toBe(-15)
    expect(gapPts(null, 60)).toBeNull()
  })
})
