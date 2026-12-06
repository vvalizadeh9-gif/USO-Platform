import { describe, expect, it } from 'vitest'
import {
  addFilter, barScale, chipsOf, columnMax, drillTarget, drillView, feedAria, filterParams, fmtN,
  hiddenToggle, lastAction, lensOf, pendingLabel, rangeError, readState, removeFilter, subOf,
  tagOf, tileSub, timeLabel, titleOf, villagePath, writeState,
} from './daybookModel'

const read = (q, own) => readState(new URLSearchParams(q), own)

describe('the URL carries the whole view', () => {
  it('round-trips period, range, lens, filters and type', () => {
    const q = 'period=custom&from=2026-11-01&to=2026-11-20&lens=province&contractor=PCOM&province=Tehran&type=ict'
    const state = read(q)
    expect(state).toMatchObject({ period: 'custom', from: '2026-11-01', to: '2026-11-20', lens: 'province', type: 'ict' })
    expect(state.filters).toEqual({ contractor: 'PCOM', province: 'Tehran' })
    expect(writeState(state).toString()).toBe(new URLSearchParams(q).toString())
  })

  it('leaves defaults out, and ignores what it does not know', () => {
    expect(writeState(read('')).toString()).toBe('')
    expect(read('period=decade&type=nope').period).toBe('day')
    expect(read('type=nope').type).toBeNull()
  })

  it('never gives a contractor the contractor lens', () => {
    expect(lensOf('contractor', true)).toBe('province')
    expect(read('lens=contractor', true).lens).toBe('province')
    expect(read('', true).lens).toBe('province')
    expect(read('', false).lens).toBe('contractor')
  })

  it('sends the period and the filters, not the lens or the type', () => {
    expect(filterParams(read('period=week&from=2026-11-28&lens=region&region=Fars&type=dt')))
      .toEqual({ period: 'week', from: '2026-11-28', region: 'Fars' })
  })

  it('reports an end before the start', () => {
    expect(rangeError(read('period=custom&from=2026-11-20&to=2026-11-01'))).toMatch(/End date is before/)
    expect(rangeError(read('period=custom&from=2026-11-01&to=2026-11-20'))).toBeNull()
    expect(rangeError(read('period=week&from=2026-11-20&to=2026-11-01'))).toBeNull()
  })
})

describe('filters', () => {
  it('stack, and one chip each', () => {
    let state = addFilter(read(''), 'province', 'Tehran')
    state = addFilter(state, 'contractor', 'PCOM')
    expect(chipsOf(state.filters).map((c) => c.label)).toEqual(['Contractor · PCOM', 'Province · Tehran'])
    expect(chipsOf(state.filters)[0].aria).toBe('Remove filter PCOM')
    expect(removeFilter(state, 'province').filters).toEqual({ contractor: 'PCOM' })
  })
})

describe('numbers and wording', () => {
  it('shows an empty cell as a dash, and scales bars per column', () => {
    expect(fmtN(0)).toBe('–')
    expect(fmtN(1234)).toBe('1,234')
    expect(barScale(5, 10)).toBe(0.5)
    expect(barScale(0, 0)).toBe(0)
    expect(columnMax([{ dt: 3 }, { dt: 9 }], 'dt')).toBe(9)
  })

  it('words the tile lines and quiet rows', () => {
    expect(tileSub({ key: 'dt', value: 12, provinces: 1 })).toBe('on 1 province')
    expect(tileSub({ key: 'filed', ict: 14, cra: 6 })).toBe('ICT 14 · CRA 6')
    expect(tileSub({ key: 'ict', rejected: 2 })).toBe('2 rejected')
    expect(lastAction(null)).toBe('no action recorded')
    expect(lastAction(0)).toBe('today')
    expect(lastAction(1)).toBe('1 day ago')
    expect(lastAction(6)).toBe('6 days ago')
  })

  it('words the toggle: province holds its quiet rows too', () => {
    expect(hiddenToggle('contractor', [{}], ['a', 'b'], false)).toBe('+ 2 with no activity and nothing waiting')
    expect(hiddenToggle('province', [{}], ['a', 'b'], false)).toBe('+ 3 with no activity')
    expect(hiddenToggle('province', [{}], ['a', 'b'], true)).toBe('Hide 3 with no activity')
    expect(hiddenToggle('contractor', [{}], [], false)).toBeNull()
  })
})

describe('the activity list', () => {
  const letter = { kind: 'letter', type: 'approved', authority: 'ICT', village_count: 3, letter: '1405/2310',
    contractor: 'PCOM', province: 'Tehran', by: 'Hossein', site_code: 'TH1', villages: [], at: '2026-12-02T11:20:00Z' }
  const dt = { kind: 'dt', type: 'dt', site_code: 'TH2', contractor: 'Kavosh', province: 'Alborz', by: 'Amir',
    village_count: 1, villages: [], at: '2026-12-02T10:50:00Z' }

  it('reads like the board', () => {
    expect(tagOf(letter)).toBe('ICT approved')
    expect(titleOf(letter)).toBe('3 villages')
    expect(subOf(letter)).toBe('Letter 1405/2310 · PCOM · Tehran · by Hossein')
    expect(tagOf(dt)).toBe('DT done')
    expect(subOf(dt)).toBe('Kavosh · Alborz · 1 village · reviewed by Amir')
    expect(feedAria(dt, 'day')).toBe('DT done, TH2, Kavosh · Alborz · 1 village · reviewed by Amir, 14:20')
  })

  it('shows Tehran time: the clock on Day, weekday in Week, the date after', () => {
    expect(timeLabel('2026-12-02T11:20:00Z', 'day')).toBe('14:50')
    expect(timeLabel('2026-12-02T11:20:00Z', 'week')).toBe('Wed 14:50')
    expect(timeLabel('2026-12-02T11:20:00Z', 'month')).toBe('2 Dec')
  })

  it('counts new activities in the singular and plural', () => {
    expect(pendingLabel(1)).toBe('1 new activity')
    expect(pendingLabel(3)).toBe('3 new activities')
  })

  it('opens a village on its own page', () => {
    expect(villagePath('CRA', 7)).toBe('/filing/cra?village=7')
  })
})

describe('the drill panel request', () => {
  it('carries the page filters, the metric and a row as one more filter', () => {
    const state = read('period=month&province=Tehran')
    expect(drillTarget(state, { metric: 'approved', authority: 'ICT', lens: 'contractor', name: 'PCOM' }))
      .toEqual({ period: 'month', province: 'Tehran', metric: 'approved', authority: 'ICT', contractor: 'PCOM' })
    const view = drillView('PCOM', 'Daybook', {}, 'dt')
    expect(view).toMatchObject({ endpoint: '/kpi/daybook/drill', xlsx: '/kpi/daybook/drill.xlsx', unit: 'sites' })
    expect(drillView('x', 'y', {}, 'filed').unit).toBe('villages')
  })
})
