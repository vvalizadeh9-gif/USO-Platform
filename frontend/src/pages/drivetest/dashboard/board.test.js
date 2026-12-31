// The numbers of the Drive test dashboard's cards (UEP-122).
import { describe, expect, it } from 'vitest'
import { dtxContractor, dtxDashboard, pastYear } from '../../../../e2e/dtxFixtures.js'
import { dataFrom, gapWords, statusOf, tilesOf, waitingTable, wordsOf } from './board'
import { monthModel } from './model'

const sumOf = (list) => list.reduce((sum, n) => sum + n, 0)

describe('the date of the data', () => {
  it('is Tehran time, and says the year only when it is another one', () => {
    expect(dataFrom(dtxDashboard)).toBe('18 Azar, 08:00')
    expect(dataFrom({ ...dtxDashboard, data_from: '2026-12-09T04:30:00' })).toBe('18 Azar, 08:00')
    expect(dataFrom({ ...dtxDashboard, data_from: '2026-03-01T21:00:00Z' })).toBe('11 Esfand 1404, 00:30')
    expect(dataFrom({ ...dtxDashboard, data_from: null })).toBe('')
  })
})

describe('the totals', () => {
  it('measures drive-tested against on air, and the parts, which add up, against drive-tested', () => {
    const { lead, pending } = tilesOf(dtxDashboard)
    expect(lead.map((t) => t.share)).toEqual([null, 88])
    const [whole, ...parts] = pending.map((t) => t.share)
    expect(whole).toBe(14)
    expect(sumOf(parts)).toBe(whole)
    expect(pending.map((t) => t.sign)).toEqual([undefined, '=', '+', '+'])
  })

  it('has no share, sum or bar for the parts of a past year, and none when nothing is tested', () => {
    const past = tilesOf(pastYear(dtxDashboard, 1404))
    expect(past.pending.slice(1).map((t) => [t.share, t.sign, t.now])).toEqual(Array(3).fill([null, '', true]))
    expect(past.bars.pending).toBeNull()
    const none = tilesOf({ ...dtxDashboard, totals: { ...dtxDashboard.totals, dt_done: { sites: 0, villages: 0 } } })
    expect(none.pending.map((t) => t.share)).toEqual([null, null, null, null])
  })
})

describe('the month strip', () => {
  const month = (data, i, unit = 'sites') => { const model = monthModel(data, unit); return [model.months[i], model] }

  it.each([['all sites', dtxDashboard], ['one contractor', dtxContractor]])('always closes: %s', (_, data) => {
    for (let i = 0; i < 9; i += 1) {
      const steps = statusOf(...month(data, i))
      const by = Object.fromEntries(steps.map((s) => [s.key, s.n]))
      expect(by.open + by.came - by.tested - (by.moved ?? 0)).toBe(by.close)
    }
  })

  it('says how far the month is from its plan and where it ends at this pace', () => {
    const { today } = dtxDashboard
    expect(wordsOf(month(dtxDashboard, 8)[0], today, 'sites')).toEqual({ late: true, verdict: '47 behind', line: '82 of 129 planned by today', aside: 'At this pace 137 of 215' })
    expect(wordsOf(month(dtxDashboard, 7)[0], today, 'sites')).toMatchObject({ verdict: '20 behind', line: '190 of 210 planned', aside: '' })
    expect(wordsOf(month(dtxDashboard, 8, 'villages')[0], today, 'villages')).toEqual({ line: '189 drive-tested. The plan is counted in sites' })
  })

  it('does not forecast in the first days of a month', () => {
    const early = { ...dtxDashboard, today: { ...dtxDashboard.today, day: 4 } }
    expect(wordsOf(month(early, 8)[0], early.today, 'sites').aside).toBe('')
  })
})

describe('the gap', () => {
  it('says how it moved over the year', () => {
    const { months } = monthModel(dtxDashboard, 'sites')
    expect(gapWords(months, 1405)).toEqual({ by: '93', way: 'Grew by', when: 'this year' })
    expect(gapWords(months, null)).toBeNull()
  })
})

describe('waiting time', () => {
  it('cuts each line by waiting time, the largest first, and adds up', () => {
    const table = waitingTable(dtxDashboard, 'sites', 'og')
    expect(table.total).toBe(389)
    expect(table.old).toBe(80)
    expect(table.rows.map((row) => row.name)).toEqual(['Kavir Towers', 'Zagros Netco', 'Alvand Link', 'Arvand Com', 'Sahand Net'])
    expect(table.rows[0].width).toBe(100)
    expect(table.steps.map((step) => step.key)).toEqual(['m1', 'm2', 'm3', 'none'])
    // No problematic site is without a date, so there is no such step.
    expect(waitingTable(dtxDashboard, 'sites', 'pr').steps.map((step) => step.key)).toEqual(['m1', 'm2', 'm3'])
  })

  it('keeps five and adds the rest up as Others', () => {
    const contractors = Array.from({ length: 9 }, (_, i) => ({ id: i, name: `C${i}`, sites: 20 - i, villages: 1 }))
    const counts = Object.fromEntries(contractors.map((c) => [`og:${c.id}`, c]))
    const data = { pending: { ...dtxDashboard.pending, contractors, ages: [{ key: 'gt_2m', counts }] } }
    const { rows } = waitingTable(data, 'sites', 'og')
    expect(rows).toHaveLength(6)
    expect(rows[5]).toMatchObject({ name: 'Others', n: 15 + 14 + 13 + 12, open: { filters: [{ key: 'state', value: 'og' }] } })
    expect(rows[5].parts).toHaveLength(1)
  })

  it('opens the sites nobody has', () => {
    const contractors = [{ id: null, name: 'No contractor', sites: 3, villages: 4 }]
    const data = { pending: { ...dtxDashboard.pending, contractors } }
    expect(waitingTable(data, 'sites', 'og').rows[0].open.filters.at(-1)).toEqual({ key: 'contractor', value: '', label: 'No contractor' })
  })
})
