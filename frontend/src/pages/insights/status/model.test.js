import { describe, expect, it } from 'vitest'
import {
  addFilter, chainCards, filterParams, fmtVs, panelFiltersFor, reasonGroups, removeFilter,
  scopeSummary, sectionView, sortRows, tabOf, tintOf,
} from './model'

describe('Status display rules (UEP-48)', () => {
  it('reads the tab from the URL, Why not done by default', () => {
    expect(tabOf('holders')).toBe('holders')
    expect(tabOf('nope')).toBe('why')
    expect(tabOf(null)).toBe('why')
  })

  it('shows six chain cards as a share of their base step, with vs national when scoped', () => {
    const chain = [
      { key: 'assigned', villages: 100, tile_pct: null, national_pct: null },
      { key: 'on_air', villages: 80, tile_pct: 80, base_label: 'assigned', national_pct: 75.5 },
      { key: 'dt_done', villages: 60, tile_pct: 60, base_label: 'on air', national_pct: null },
      { key: 'ict_approved', villages: 30, tile_pct: 30, base_label: 'DT done', national_pct: 40 },
      { key: 'cra_approved', villages: 20, tile_pct: 20, base_label: 'DT done', national_pct: 20 },
      { key: 'both_approved', villages: 10, tile_pct: 10, base_label: 'DT done', national_pct: 10 },
    ]
    const cards = chainCards(chain)
    expect(cards.map((c) => c.label)).toEqual(['Total villages', 'On air', 'DT done', 'ICT approved', 'CRA approved', 'Approved by both'])
    expect(cards[1].siteNoun).toBe('work items')
    expect(cards[3].siteNoun).toBe('sites')
    expect(cards[1].vsNational).toBe(4.5)
    expect(cards[2].vsNational).toBeNull()
    expect(fmtVs(-10)).toBe('−10 vs national')
    expect(fmtVs(4.5)).toBe('+4.5 vs national')
    expect(chainCards(chain, true)).toHaveLength(6)
  })

  it('groups reasons, merges a reason held by two owners, biggest first, in the box unit', () => {
    const column = { rows: [
      { group: 'Rejected', reason: 'Rejected · MS', villages: 2, sites: 1, tone: 'bad' },
      { group: 'Waiting', reason: 'Not started', villages: 5, sites: 4, tone: 'progress' },
      { group: 'Rejected', reason: 'Rejected · MS', villages: 4, sites: 2, tone: 'bad' },
    ] }
    expect(reasonGroups(column).map((g) => [g.group, g.count, g.rows.map((r) => [r.reason, r.count, r.tone])])).toEqual([
      ['Rejected', 6, [['Rejected · MS', 6, 'pr']]], ['Waiting', 5, [['Not started', 5, 'ns']]]])
    expect(reasonGroups(column, 'sites').map((g) => g.count)).toEqual([4, 3])
  })

  it('sorts holders by any column, Drive test high to low by default', () => {
    const rows = [{ label: 'B', ict: 3, dt: 1 }, { label: 'A', ict: 9, dt: 0 }, { label: 'C', ict: 3, dt: 2 }]
    expect(sortRows(rows).map((r) => r.label)).toEqual(['C', 'B', 'A'])
    expect(sortRows(rows, 'ict').map((r) => r.label)).toEqual(['A', 'B', 'C'])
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
