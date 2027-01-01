import { describe, expect, it } from 'vitest'
import { isoToDay } from '../../../lib/shamsi'
import {
  daysOf, itemWords, lastWork, listParams, listWords, ordered, periodChange, periodParams, readView, spanOf, stepChange, tabOf, takeChange, writeView,
} from './board'

const day = isoToDay
const read = (text, own = false) => readView(new URLSearchParams(text), own)
const PERIOD = { from: '2026-11-26', last: '2026-12-02', first: '2026-09-23', today: '2026-12-02', prev: '2026-11-25', next: null }
const span = spanOf(PERIOD)

describe('the address', () => {
  it('opens on the last 7 days of every contractor', () => {
    expect(read('')).toEqual({ period: 'last7', from: null, to: null, lens: 'contractor', tab: 'all', step: null, who: null })
    expect(writeView(read(''), false).toString()).toBe('')
  })
  it('reads back what it wrote', () => {
    const text = 'period=custom&from=2026-11-01&to=2026-11-20&lens=rm&tab=ict&step=rejected&rm=Leila'
    expect(writeView(read(text), false).toString()).toBe(text)
  })
  it.each([
    ['period=week', { period: 'last7' }], ['period=year', { period: 'month' }], ['type=ict', { tab: 'ict' }],
    ['tab=dt&step=filed', { tab: 'dt', step: null }], ['period=custom&from=2026-11-20&to=2026-11-01', { period: 'last7', from: null, to: null }],
  ])('understands ?%s', (text, want) => expect(read(text)).toMatchObject(want))
  it('keeps a contractor on its provinces', () => expect(read('lens=rm', true).lens).toBe('province'))
})

it('asks the server for the tab, and the list for one member and one number', () => {
  const view = read('tab=dt&step=sites&contractor=Kavir')
  expect(periodParams(view)).toEqual({ period: 'last7', work: 'dt' })
  expect(listParams(view)).toEqual({ period: 'last7', work: 'dt', step: 'dt', contractor: 'Kavir' })
})

describe('the days', () => {
  it('stay where they are when the period changes', () => {
    expect(periodChange('month', read(''), span)).toEqual({ period: 'month', from: null, to: null })
    expect(periodChange('custom', read(''), span)).toEqual({ period: 'custom', from: day('2026-11-19'), to: day('2026-12-02') })
  })
  it('step by the whole period, and stop at today and at the first day', () => {
    expect(stepChange(-1, read(''), PERIOD, span)).toEqual({ from: day('2026-11-25') })
    expect(stepChange(1, read(''), PERIOD, span)).toBeNull()
    const custom = read('period=custom&from=2026-09-25&to=2026-09-28')
    const early = { ...span, from: custom.from, to: custom.to }
    expect(stepChange(-1, custom, PERIOD, early)).toEqual({ from: span.first, to: day('2026-09-24') })
    expect(stepChange(1, custom, PERIOD, early)).toEqual({ from: day('2026-09-29'), to: day('2026-10-02') })
  })
  it('taken from the calendar are a day or a custom period', () => {
    expect(takeChange(5, 5, 9)).toEqual({ period: 'day', from: 5, to: null })
    expect(takeChange(9, 9, 9)).toEqual({ period: 'day', from: null, to: null })
    expect(takeChange(5, 9, 9)).toEqual({ period: 'custom', from: 5, to: 9 })
  })
})

describe('the words', () => {
  const none = { dt: 0, dt_villages: 0, filed: 0, filed_ict: 0, filed_cra: 0, ict: 0, ict_rejected: 0, cra: 0, cra_rejected: 0 }
  it('order by the work done, rejections not counted, no owner last', () => {
    const rows = [{ ...none, key: 'a', ict_rejected: 90 }, { ...none, key: 'b', filed: 3 }, { ...none, key: 'n', filed: 99, nobody: true }, { ...none, key: 'c', dt_villages: 5 }]
    expect(ordered(rows, tabOf({ tab: 'all' }).columns).map((r) => r.key)).toEqual(['c', 'b', 'a', 'n'])
  })
  it('say when the last work was', () => {
    expect(lastWork({ last: '2026-12-02T11:00:00Z' }, span.today)).toBe('last work today 14:30')
    expect(lastWork({ last: '2026-11-30T11:00:00Z' }, span.today)).toBe('last work 30 Nov')
    expect(lastWork({ last: null }, span.today)).toBe('no work yet')
  })
  it('sum up the list', () => {
    expect(listWords('dt', { ...none, dt: 1, dt_villages: 2 })).toBe('2 villages in 1 site')
    expect(listWords('ict', { ...none, filed: 4, ict: 1, ict_rejected: 2 })).toBe('5 villages, 2 rejected')
    expect(listWords('ict', { ...none, ict_rejected: 1 })).toBe('1 village rejected')
  })
  it('tell what happened, under its Tehran day', () => {
    expect(itemWords({ type: 'dt', site_code: 'TH1' })).toEqual({ what: 'Site TH1', did: 'drive-tested', look: 'done' })
    expect(itemWords({ type: 'rejected', authority: 'CRA', villages: [1] })).toEqual({ what: '1 village', did: 'rejected by CRA', look: 'bad' })
    expect(daysOf([{ at: '2026-12-01T21:00:00Z' }, { at: '2026-12-01T20:00:00Z' }]).map((d) => d.name)).toEqual(['Wednesday 2 Dec', 'Tuesday 1 Dec'])
  })
})
