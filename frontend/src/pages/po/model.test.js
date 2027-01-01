import { describe, expect, it } from 'vitest'
import { isReady, linesOf, listsOf, noteOf, priced, scopeText, sheetsOf, siteCheck, sitesIn, sumOf } from './model'

const line = (share) => ({ text: `P1:[E1001] {tower}-{category} {paid} ${share}`, share })
const job = (more) => ({
  key: 'k', site: 'E1001', supplier: 'Alfa', kind: 'classic', status: 'new', month: 140510, day: '2026-12-25', tower: '48', factor: 1, share: 1, province: 'Gilan',
  scopes: ['SA', 'F', 'CWC', 'TI'], left: ['SA', 'F', 'CWC', 'TI'], prices: { A: 1500, C: 1001 }, forced: null, notes: [], bought: [], lines: [0.1, 0.08, 0.02, 0.4, 0.32, 0.08].map(line), ...more,
})
const data = { bonus: 0.1, towers: { 48: { A: 1500, C: 1001 } }, paid: { bonus: '+BND', advance: '(DP included)' }, repeats: [] }
const with_ = (more, terms = { Alfa: { category: 'C', bonus: false } }, towers = {}) => priced(job(more), { terms, towers, data })

describe('PO calculation figures', () => {
  it('prices by the contractor terms, and by rule where the category is fixed', () => {
    expect(with_().amount).toBe(1001)
    expect(with_({}, { Alfa: { category: 'C', bonus: true } }).amount).toBe(1101)
    expect(with_({ forced: 'A' }).amount).toBe(1500)
    expect(with_({}, {}).missing).toEqual(['category'])
  })
  it('asks for a missing tower and prices once it is chosen', () => {
    expect(with_({ tower: null, prices: {} })).toMatchObject({ amount: null, missing: ['tower'] })
    expect(with_({ tower: null, prices: {}, share: 0.25 }, undefined, { E1001: '48' }).amount).toBe(250)
  })
  it('never adds the bonus to a TI price update', () => {
    expect(with_({ kind: 'ti_update', forced: 'C', prices: { C: 100 } }, { Alfa: { bonus: true } }).amount).toBe(100)
  })
  it('makes six lines that add up to the rial', () => {
    const lines = linesOf(with_(), data.paid)
    expect(lines.reduce((sum, l) => sum + l.amount, 0)).toBe(1001)
    expect(lines[0].text).toBe('P1:[E1001] GF-SS3-48-C (DP included) 0.1')
  })
  it('keeps what needs a check out of the sum and the file', () => {
    const jobs = [with_(), with_({ key: 'b', status: 'check', notes: ['sa open'] }), with_({ key: 'c', month: 140509 }), with_({ key: 'd', status: 'issued', left: [] })]
    const lists = listsOf(jobs, 140510)
    expect([lists.due.length, lists.earlier.length, lists.issued.length]).toEqual([2, 1, 1])
    expect(sumOf(lists.due)).toBe(1001)
    expect(lists.due.filter(isReady)).toHaveLength(1)
    expect(sheetsOf(lists.due, data.paid).map((s) => s.rows.length)).toEqual([7, 2])
  })
  it('names scopes and what IFS has', () => {
    expect(scopeText(['F', 'CWC', 'TI'])).toBe('CW + TI')
    expect(scopeText(['CWC'])).toBe('CW completion')
    expect(noteOf(job({ status: 'partly', left: ['TI'] }))).toBe('SA + CW bought')
  })
  it('reads site IDs from any text and tells each scope', () => {
    expect(sitesIn('e1001, E1001\nH2002 abc')).toEqual(['E1001', 'H2002'])
    const sites = { E1001: { flow: 'Domain', waiting: [[['TI'], 'SOA']], bought: [{ type: 'domain', scopes: ['SA'], supplier: 'Beta', orders: ['7'], day: '2026-10-01' }] } }
    const found = siteCheck('E1001', { ...data, sites }, [with_({ scopes: ['F', 'CWC'], left: ['F', 'CWC'] })])
    expect(found.scopes.map((s) => s.state)).toEqual(['bought', 'due', 'due', 'waiting'])
    expect(siteCheck('X1', { ...data, sites }, [])).toBeNull()
  })
})
