import { describe, expect, it } from 'vitest'
import {
  addFilter, chainCards, filterParams, fmtVs, panelFiltersFor, reasonRows, removeFilter,
  scopeSummary, sectionView, sortRows, tabOf, tintOf,
} from './model'

describe('Status display rules (UEP-48)', () => {
  it('reads the tab from the URL, Why not done by default', () => {
    expect(tabOf('holders')).toBe('holders')
    expect(tabOf('nope')).toBe('why')
    expect(tabOf(null)).toBe('why')
  })

  it('shows five chain cards as a share of the total, with vs national when scoped', () => {
    const chain = [
      { key: 'assigned', villages: 100, pct_total: 100, national_pct: 100 },
      { key: 'on_air', villages: 80, pct_total: 80, national_pct: 75.5 },
      { key: 'dt_done', villages: 60, pct_total: 60, national_pct: null },
      { key: 'ict_approved', villages: 30, pct_total: 30, national_pct: 40 },
      { key: 'cra_approved', villages: 20, pct_total: 20, national_pct: 20 },
      { key: 'both_approved', villages: 10, pct_total: 10, national_pct: 10 },
    ]
    const cards = chainCards(chain)
    expect(cards.map((c) => c.label)).toEqual(['Total villages', 'On air', 'DT done', 'ICT approved', 'CRA approved'])
    expect(cards[1].vsNational).toBe(4.5)
    expect(cards[2].vsNational).toBeNull()
    expect(fmtVs(-10)).toBe('−10 vs national')
    expect(fmtVs(4.5)).toBe('+4.5 vs national')
    expect(chainCards(chain, true)).toHaveLength(6)
  })

  it('merges a reason held by two owners into one row, most villages first', () => {
    const rows = reasonRows({ rows: [
      { reason: 'Rejected · MS', villages: 2, oldest_days: 10, tone: 'bad' },
      { reason: 'Not started', villages: 5, oldest_days: 400, tone: 'progress' },
      { reason: 'Rejected · MS', villages: 4, oldest_days: 90, tone: 'bad' },
    ] })
    expect(rows.map((r) => [r.reason, r.villages, r.oldest, r.tone])).toEqual([
      ['Rejected · MS', 6, 90, 'pr'], ['Not started', 5, 400, 'ns']])
  })

  it('sorts holders by any column, Total high to low by default', () => {
    const rows = [{ label: 'B', total: 3, dt: 1 }, { label: 'A', total: 9, dt: 0 }, { label: 'C', total: 3, dt: 2 }]
    expect(sortRows(rows).map((r) => r.label)).toEqual(['A', 'B', 'C'])
    expect(sortRows(rows, 'dt', 1).map((r) => r.label)).toEqual(['A', 'B', 'C'])
    expect(tintOf(5, 10)).toBe(50)
    expect(tintOf(0, 10)).toBe(0)
  })

  it('adds, replaces and removes panel filters; the stage takes its reason with it', () => {
    let f = panelFiltersFor({ column: 'dt', reason: 'Not started' })
    expect(filterParams(f)).toEqual(['col:dt', 'reason:Not started'])
    f = addFilter(f, 'contractor', 'RP-Alpha')
    f = addFilter(f, 'contractor', 'RP-Beta')
    expect(filterParams(f)).toEqual(['col:dt', 'reason:Not started', 'contractor:RP-Beta'])
    expect(filterParams(removeFilter(f, 'col'))).toEqual(['contractor:RP-Beta'])
    expect(filterParams(panelFiltersFor({ column: 'ict', groupBy: 'contractor', key: 'X', province: 'تهران' })))
      .toEqual(['col:ict', 'province:تهران', 'contractor:X'])
  })

  it('lists eight rows a section, then "+n more"', () => {
    const view = sectionView(Array.from({ length: 11 }, (_, i) => i))
    expect(view.shown).toHaveLength(8)
    expect(view.more).toBe(3)
  })

  it('summarises the scope on the filter button', () => {
    expect(scopeSummary({ scope: null, comparer: true })).toBe('Villages · Whole country')
    expect(scopeSummary({ scope: null, comparer: false, ownLabel: 'A. Karimi' })).toBe('Villages · My area · A. Karimi')
    expect(scopeSummary({ scope: { lens: 'contractor', key: 'RP' }, comparer: true })).toBe('Villages · Contractor · RP')
    expect(scopeSummary({ scope: { lens: 'contractor', key: 'RP' }, comparer: false })).toBe('Villages · My area · RP')
  })
})
