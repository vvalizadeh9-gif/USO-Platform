import { describe, expect, it } from 'vitest'
import { checkOf } from '../../../e2e/dtAppFixtures.js'
import { itemsOf, shown } from './reportItems'

const techs = (items) => [...new Set(items.map((i) => i.tech))]

describe('itemsOf', () => {
  it('has the items of the technologies asked for', () => {
    expect(itemsOf({ rows: [], technologies: ['2G', '4G'] }).map((i) => i.label)).toEqual([
      '2G signal level', '2G signal quality', '4G signal level', '4G signal quality', '4G download, average', '4G download, minimum', '4G upload, average'])
  })

  it('falls back to what a report was checked for, then to all 12', () => {
    expect(techs(itemsOf({ rows: [{ check: checkOf(['3G']) }], technologies: [] }))).toEqual(['3G'])
    expect(itemsOf({ rows: [{}], technologies: ['5G'] })).toHaveLength(12)
  })
})

describe('shown', () => {
  it.each([[96.996, '%', '96.99%'], [97, '%', '97%'], [5000, 'kbps', '5 Mbps'], [4999.9, 'kbps', '4.99 Mbps'], [256, 'kbps', '0.256 Mbps']])('never rounds %s %s up', (value, unit, text) => {
    expect(shown(value, unit)).toBe(text)
  })
})
