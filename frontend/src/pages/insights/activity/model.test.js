import { describe, expect, it } from 'vitest'
import { byDay, clockOf, filterName, isFriday, listParams, listSummary, pick, readView, secondOf, tagOf, titleOf, writeView } from './model'

const read = (query, own = false) => readView(new URLSearchParams(query), own)
const address = (view, own = false) => decodeURIComponent(writeView(view, own).toString())

describe('the address carries everything', () => {
  it.each(['', 'period=week&from=2026-11-28&lens=province&type=ict&province=Fars', 'period=month&coordinator=Farid'])('keeps "%s"', (query) => {
    expect(address(read(query))).toBe(query)
  })

  it.each([
    ['a year opens its month', 'period=year&from=2026-11-01', 'period=month&from=2026-11-01'],
    ['own dates open the month of the first', 'period=custom&from=2026-11-01&to=2026-11-20', 'period=month&from=2026-11-01'],
    ['a CRA region is dropped', 'lens=region&region=Fars', ''],
    ['of two filters the grouping one stays', 'lens=province&contractor=Kavir&province=Fars', 'lens=province&province=Fars'],
    ['nonsense opens today', 'period=decade&from=soon&type=nope', ''],
  ])('an old link: %s', (_, old, now) => expect(address(read(old))).toBe(now))

  it('gives a contractor its provinces only', () => {
    expect(read('lens=coordinator&contractor=Other', true)).toMatchObject({ lens: 'province', member: null })
    expect(address(read('lens=province', true), true)).toBe('')
  })
})

describe('the filter of the list', () => {
  const kavir = { lens: 'contractor', key: 'Kavir' }

  it('goes on with a number, moves to another one, and off with the same one', () => {
    const on = { ...read('period=week'), ...pick(read(''), 'ict', kavir) }
    expect(listParams(on)).toEqual({ period: 'week', type: 'ict', contractor: 'Kavir' })
    expect(pick(on, 'dt')).toEqual({ type: 'dt', member: null })
    expect(pick(on, 'ict', { ...kavir })).toEqual({ type: null, member: null })
  })

  it('is named on the chip, and counted under the title', () => {
    const rows = [{ key: 'Kavir', label: 'Kavir Towers' }]
    expect(filterName({ type: 'ict', member: kavir }, rows)).toBe('Kavir Towers: ICT approved')
    expect(filterName({ type: null, member: kavir }, rows)).toBe('Kavir Towers')
    expect(listSummary(null, { total: 1, counts: {} })).toBe('1 activity')
    expect(listSummary('dt', { total: 3, counts: { dt: 1200 } })).toBe('1,200 sites')
    expect(listSummary('ict', { total: 3, counts: { ict: 1, ict_rejected: 2 } })).toBe('1 village approved, 2 rejected')
  })
})

it('words the second line of a card, and marks rejections', () => {
  const totals = { dt_villages: 1, filed_ict: 14, filed_cra: 6, ict_rejected: 2, cra_rejected: 0 }
  expect(['dt', 'filed', 'ict', 'cra'].map((key) => secondOf(key, totals))).toEqual([
    { text: '1 village' }, { text: 'ICT 14, CRA 6' }, { text: '2 rejected', bad: true }, { text: '0 rejected', bad: false },
  ])
})

it('reads an activity in Tehran time, under its day', () => {
  const filing = { type: 'filed', authority: 'CRA', villages: [{}], at: '2026-12-02T20:00:00Z' }
  const test = { type: 'dt', site_code: 'TH2', villages: [{}, {}], at: '2026-12-02T21:00:00Z' }
  expect([titleOf(filing), tagOf(filing), clockOf(filing)]).toEqual(['1 village', 'CRA filed', '23:30'])
  expect([titleOf(test), tagOf(test), clockOf(test)]).toEqual(['Site TH2', 'Drive-tested', '00:30'])
  expect(byDay([test, filing]).map(([day]) => day)).toEqual(['Thursday 3 Dec', 'Wednesday 2 Dec'])
  expect([isFriday('2026-11-27'), isFriday('2026-11-28')]).toEqual([true, false])
})
