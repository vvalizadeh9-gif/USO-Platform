// The cards of the Acceptance dashboard (UEP-123): the sums a reader checks.
import { describe, expect, it } from 'vitest'
import { accxDashboard, accxProgress } from '../../../../e2e/accxFixtures.js'
import { authorityTable, missingTable, statusOf, tilesOf, wordsOf } from './board'
import { allYearsMonth, monthModel } from './model'

const sum = (list) => list.reduce((a, b) => a + b, 0)
const modelOf = (plan) => monthModel({ periods: accxDashboard.periods, progress: accxProgress, plan, stream: 'village', unit: 'villages', basket: false, planOnly: true })
const { today } = accxDashboard
const count = (villages) => ({ villages, sites: 1 })
/** The dashboard with other counts in one view. */
const withStream = (stream, totals, rest) => ({ ...accxDashboard, ...rest, totals: { ...accxDashboard.totals, streams: { ...accxDashboard.totals.streams, [stream]: totals } } })

describe('totals', () => {
  it.each(['village', 'ict', 'cra'])('%s: percentages add up, and so do the villages', (stream) => {
    const { lead, pending: [left, ...parts] } = tilesOf(accxDashboard, stream)
    expect(lead[1].share + left.share).toBe(100)
    expect(sum(parts.map((p) => p.share))).toBe(left.share)
    expect(sum(parts.map((p) => p.sites))).toBe(left.sites)
    expect(parts.map((p) => [p.name, p.sign, p.villages])).toEqual([['Rejected', '=', 'must be fixed'], ['No answer yet', '+', 'to follow up']])
  })

  it('says less than 1% instead of 0% when there are some', () => {
    const { pending } = tilesOf(withStream('ict', { dt_done: count(10000), approved: count(9998), remaining: count(2), waiting: count(2), rejected: count(0) }), 'ict')
    expect(pending.map((tile) => tile.share)).toEqual(['<1', 0, '<1'])
  })

  it('of a past year have no share and no sum for the parts, which are of now', () => {
    const { pending, bars } = tilesOf({ ...accxDashboard, status_today_only: true }, 'village')
    expect(pending.slice(1).map((p) => [p.name, p.share, p.sign, p.now])).toEqual([['Rejected', null, '', true], ['No answer yet', null, '', true]])
    expect(bars.pending).toBeNull()
  })
})

describe('the month', () => {
  it('is a sum: Open + DT − Accepted = Close', () => {
    const [open, tested, accepted, close] = statusOf(modelOf('internal').months[8], 'village')
    expect([open, tested, accepted, close].map((s) => s.name)).toEqual(['Open', 'DT', 'Accepted', 'Close'])
    expect(open.n + tested.n - accepted.n).toBe(close.n)
    expect(statusOf(allYearsMonth(accxDashboard, 'cra', 'villages'), 'cra').map((s) => s.name)).toEqual(['DT', 'Approved', 'Remaining now'])
  })

  it('says how far it is from its plan and where it ends', () => {
    expect(wordsOf(modelOf('internal').months[8], today, 'village', '')).toEqual({
      late: true, verdict: '62 behind', line: '118 of 180 planned by today', aside: 'At this pace 197 of 300',
    })
    expect(wordsOf(modelOf('internal').months[8], { ...today, day: 3 }, 'village', '').aside).toBe('')
    expect(wordsOf(modelOf('internal').months[10], today, 'village', '').line).toBe('300 planned')
  })

  it('says why there is no plan', () => {
    expect(wordsOf(modelOf(null).months[8], today, 'cra', 'CRA region')).toEqual({ line: '118 approved. No plan for one CRA region' })
    expect(wordsOf(modelOf(null).months[8], today, 'village', '')).toEqual({ line: '118 accepted' })
  })
})

describe('what is left', () => {
  it('of both: two lines for ICT, two for CRA, each opening its own villages', () => {
    const { rows, approvals, villages } = missingTable(accxDashboard)
    expect(rows.map((r) => [r.from, r.status, r.n])).toEqual([
      ['ICT', 'Rejected', 242], ['809 left', 'No answer yet', 567], ['CRA', 'Rejected', 242], ['809 left', 'No answer yet', 567],
    ])
    expect([approvals, villages]).toEqual([1618, 809])
    expect(rows[3].open).toEqual({ root: 'waiting', stream: 'cra', base: [], today: true, name: 'CRA, no answer yet' })
    expect(sum(rows[1].parts.map((p) => p.n))).toBe(567)
  })

  it('of one: rejected by reason, the five largest and Others', () => {
    const { rows, total, head, old } = authorityTable(accxDashboard, 'ict', 'rejected')
    expect([head, rows.length, rows[5].name, rows[5].n, total]).toEqual(['Reason', 6, 'Others', 35, 242])
    expect(rows[0].open).toMatchObject({ root: 'rejected', stream: 'ict', base: ['cat:Coverage gap'], name: 'Coverage gap' })
    expect(rows[5].open.base).toEqual([])
    expect(old).toBeGreaterThan(0)
  })

  it('of one: no answer yet by contractor, or by the place for one contractor', () => {
    const { rows, steps } = authorityTable(accxDashboard, 'cra', 'waiting')
    expect(rows.map((r) => r.name)).toEqual(['Kavir Towers', 'Zagros Netco', 'Alvand Link', 'Arvand Com', 'Sahand Net', 'Others'])
    expect(sum(rows.map((r) => r.n))).toBe(567)
    expect(rows[0].open).toMatchObject({ root: 'waiting', base: ['contractor:1'] })
    expect(steps.at(-1).name).toBe('No date')
    const by = (key, label) => ({ ...accxDashboard, remaining: { ...accxDashboard.remaining, cra: { ...accxDashboard.remaining.cra, waiting_by: { key, rows: [{ key: '1', label, ...count(9) }] } } } })
    const region = authorityTable(by('region', 'South East'), 'cra', 'waiting')
    expect([region.head, region.rows[0].name, region.rows[0].open.base[0]]).toEqual(['CRA region', 'South East', 'region:1'])
    expect(authorityTable(by('province', 'کرمان'), 'cra', 'waiting').rows[0].name).toBe('Kerman')
  })
})
