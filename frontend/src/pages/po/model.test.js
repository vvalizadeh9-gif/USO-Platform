import { describe, expect, it } from 'vitest'
import { PROVINCES, checked, contractorFrom, linesOf, newRow, prepare, priceOf, pricedRows, provinceOf, rowsFrom, sheetsOf, sumOf, termsFrom, towerFrom, typeFrom } from './model'

const ALL = ['SA', 'F', 'CWC', 'TI']
const type = (scopes, share) => ({ scopes, share, lines: [0.1, 0.08, 0.02, 0.4, 0.32, 0.08].map((s) => ({ text: `P1:[{site}] {tower}-{category} {paid} ${s}`, share: s })) })
// Every price and name here is invented.
const data = prepare({
  bonus: 0.1, shares: { SA: 0.05, F: 0.45, CWC: 0.25, TI: 0.25 }, towers: { 48: { A: 1500, B: 1201, C: 1001 }, NB36: { A: 1000, B: 900, C: 800 } },
  types: { classic: type(ALL, 1), star_sa: type(['F', 'CWC', 'TI'], 0.95), star_ti: type(['SA', 'F', 'CWC'], 0.75), sa: type(['SA'], 0.05), cw: type(['F', 'CWC'], 0.7), ti: type(['TI'], 0.25), foundation: type(['F'], 0.45), completion: type(['CWC'], 0.25) },
  provinces: { GILAN: { region: 'R1', factor: 1, forced: null }, 'SISTAN and BALOUCHESTAN': { region: 'R10', factor: 1.2, forced: 'A' } },
  paid: { bonus: '+BND', advance: '(DP included)' }, contractors: { 'Alfa Co': { category: 'C', bonus: false }, 'Beta, Ltd': { category: 'B', bonus: true } }, codes: { ALFA_X: 'Alfa Co' },
  sites: { E1001: { province: 'GILAN', tower: '48', flow: 'Classic', contractors: { main: 'Alfa Co', ti: 'Beta, Ltd' } } },
  orders: { E1001: [{ scopes: ['SA'], supplier: 'Alfa Co', orders: ['7'], day: '2026-10-01', amount: 50 }] },
})
const rowsOf = (given, contractors = data.contractors) => pricedRows(given.map((g) => newRow(g, data)), data, contractors)

describe('PO price', () => {
  it('follows tower, category, region, share and the bonus', () => {
    const pick = { type: 'classic', tower: '48', category: 'C', province: 'Gilan', bonus: false }
    expect(priceOf(pick, data)).toMatchObject({ category: 'C', amount: 1001 })
    expect(priceOf({ ...pick, bonus: true }, data).amount).toBe(1101)
    expect(priceOf({ ...pick, type: 'ti' }, data)).toMatchObject({ amount: 250, parts: { TI: 250 } })
    expect(priceOf({ ...pick, province: 'Sistan & Baluchestan' }, data)).toMatchObject({ category: 'A', amount: 1800 })
  })
})

describe('PO request', () => {
  it('needs only the ID of a site that SMART knows', () => {
    expect(rowsOf([{ site: 'E1001' }])[0]).toMatchObject({ type: 'classic', province: 'Gilan', tower: '48', contractor: 'Alfa Co', category: 'C', amount: 1001, missing: [] })
    expect(rowsOf([{ site: 'E1001', type: 'ti' }])[0]).toMatchObject({ contractor: 'Beta, Ltd', bonus: true })
  })
  it('says what is missing and gives no amount', () => {
    expect(rowsOf([{ site: 'X9999' }])[0]).toMatchObject({ amount: null, missing: ['PO type', 'province', 'tower', 'contractor'] })
    expect(rowsOf([{ site: 'E1001', contractor: 'New Co' }])[0].missing).toEqual(['category'])
  })
  it('stops the same work that is asked for twice', () => {
    const rows = rowsOf([{ site: 'E1001' }, { site: 'E1001', type: 'ti' }])
    expect(rows[1].missing).toEqual(['twice'])
    expect(sumOf(rows)).toBe(1001)
    expect(rowsOf([{ site: 'E1001', type: 'sa', contractor: 'Alfa Co' }, { site: 'E1001', type: 'ti' }]).map((r) => r.twice)).toEqual([false, false])
  })
  it('reads a pasted table in any order of columns', () => {
    const text = 'No\tContractor\tSite ID\tTower\tProvince\tType\n36\tAlfa Co\te1001\tGF-SS3-48\tGuilan\tClassic*\n2\tUnknown Co\tE1002\tNB 36\tSistan va Balouchestan\tTI'
    expect(rowsFrom(text, data)).toEqual([
      { site: 'E1001', contractor: 'Alfa Co', tower: '48', province: 'Gilan', type: 'star_sa' },
      { site: 'E1002', contractor: 'Unknown Co', tower: 'NB36', province: 'Sistan & Baluchestan', type: 'ti' },
    ])
    expect(rowsFrom('E1002_CU E1001-FTK', { ...data, sites: { E1002_CU: {} } }).map((r) => r.site)).toEqual(['E1002_CU', 'E1001'])
    expect(rowsFrom('E1001, E1002 H3003\nhello', data).map((r) => r.site)).toEqual(['E1001', 'E1002', 'H3003'])
  })
  it('knows the words people use', () => {
    expect(['Classic', 'Classic star −SA', 'Classic star −TI', 'New site', 'SA', 'CW domain', 'CW completion', 'TI Full'].map(typeFrom)).toEqual(['classic', 'star_sa', 'star_ti', 'classic', 'sa', 'cw', 'completion', 'ti'])
    expect(['Kerman', 'KERMANSHAH', 'Khorasan Jonobi', 'West Azarbaijan', 'KOHGILUYEH&BOYER AHMAD', 'CHAHARMAHAL and BAKHTYARI', 'Esfahan', 'East Azarbaijan'].map(provinceOf))
      .toEqual(['Kerman', 'Kermanshah', 'South Khorasan', 'West Azerbaijan', 'Kohgiluyeh & Boyer-Ahmad', 'Chaharmahal & Bakhtiari', 'Isfahan', 'East Azerbaijan'])
    expect(PROVINCES.filter((p) => provinceOf(p) !== p)).toEqual([])
    expect([towerFrom('48-WCS', data.towers), towerFrom('NB36', data.towers), towerFrom('90 m', data.towers)]).toEqual(['48', 'NB36', null])
    expect(contractorFrom('alfa_x', data)).toBe('Alfa Co')
    expect(termsFrom('Alfa Co, B\nNew Co\tcat A\nheading', data)).toEqual({ 'Alfa Co': 'B', 'New Co': 'A' })
  })
})

describe('IFS check', () => {
  it('finds the order of the same work, and what is left to issue', () => {
    const [classic, ti] = [...checked(rowsOf([{ site: 'E1001' }]), data), ...checked(rowsOf([{ site: 'E1001', type: 'ti' }]), data)]
    expect([classic.orders.length, classic.rest]).toEqual([1, 'star_sa'])
    expect([ti.orders.length, ti.rest]).toEqual([0, null])
  })
  it('writes six lines that add up to the rial', () => {
    const [row] = rowsOf([{ site: 'E1001' }])
    const lines = linesOf(row, data)
    expect(lines.reduce((sum, l) => sum + l.amount, 0)).toBe(1001)
    expect(lines[0].text).toBe('P1:[E1001] GF-SS3-48-C (DP included) 0.1')
    expect(sheetsOf([row], data).map((s) => s.rows.length)).toEqual([7, 2])
  })
})
