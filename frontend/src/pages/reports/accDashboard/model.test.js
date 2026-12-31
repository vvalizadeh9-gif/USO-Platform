// The numbers of the Acceptance dashboard (UEP-75).
import { describe, expect, it } from 'vitest'
import { accxDashboard, accxProgress } from '../../../../e2e/accxFixtures.js'
import {
  causesOf, drillParams, monthFacts, monthModel, planKind, remainingOf, rowName, shares, stepsOf, totalsOf, waitingOf,
} from './model'
import { spoken } from '../../../components/insights-kit/periods'

const sum = (list) => list.reduce((a, b) => a + b, 0)
const year = (changes) => ({ data: accxDashboard, progress: accxProgress, stream: 'village', unit: 'villages', allYears: false, oneContractor: false, ...changes })
const months = (changes) => monthModel({ periods: accxDashboard.periods, progress: accxProgress, plan: 'internal', stream: 'village', unit: 'villages', basket: false, ...changes })
const WORDS = { done: 'Accepted', gapView: false }

describe('percentages', () => {
  it('always add up to the whole', () => {
    for (const parts of [[1, 1, 1], [0, 0, 7], [333, 333, 334], [996, 2, 2]]) expect(sum(shares(parts, sum(parts)))).toBe(100)
    expect(shares([0, 0], 0)).toEqual([0, 0])
  })

  it.each(['village', 'ict', 'cra'])('%s: accepted and remaining make 100, and the parts make remaining', (stream) => {
    const { tested, accepted, remaining, parts } = totalsOf(accxDashboard, stream)
    expect(tested.percent).toBe(100)
    expect(accepted.percent + remaining.percent).toBe(100)
    expect(sum(parts.map((p) => p.percent))).toBe(remaining.percent)
    expect(sum(parts.map((p) => p.count.villages))).toBe(remaining.count.villages)
  })

  it('has the same two parts in each view', () => {
    const names = (stream) => totalsOf(accxDashboard, stream).parts.map((p) => p.name)
    for (const stream of ['village', 'ict', 'cra']) expect(names(stream)).toEqual(['No answer yet', 'Rejected'])
  })

  it('of a past year compare its parts with everything drive-tested by today', () => {
    const count = (villages) => ({ villages, sites: 1 })
    const data = {
      status_today_only: true,
      totals: {
        dt_done_today: count(1000),
        streams: { village: { dt_done: count(200), approved: count(150), remaining: count(50), waiting: count(300), rejected: count(100) } },
      },
      remaining: { village: { rows: [] } },
    }
    const { past, accepted, remaining, parts } = totalsOf(data, 'village')
    expect(past).toBe(true)
    expect([accepted.percent, remaining.percent]).toEqual([75, 25])
    expect(parts.map(({ name, percent }) => [name, percent])).toEqual([['No answer yet now', 30], ['Rejected now', 10]])
  })
})

describe('the plan', () => {
  it('is the Internal PIP for MTN and the Contractor PIP for one contractor', () => {
    expect(planKind(year())).toBe('internal')
    expect(planKind(year({ oneContractor: true }))).toBe('contractor')
    expect(planKind(year({ progress: { ...accxProgress, internal_visible: false } }))).toBeNull()
  })

  it('is absent for sites, one province and all years', () => {
    expect(planKind(year({ unit: 'sites' }))).toBeNull()
    expect(planKind(year({ data: { ...accxDashboard, plans_available: false } }))).toBeNull()
    expect(planKind(year({ allYears: true }))).toBeNull()
  })

  it('is absent when it covers more than the user sees', () => {
    const [first, ...rest] = accxProgress.months
    const wider = { ...first, village: { ...first.village, internal_actual: first.village.approved + 5 } }
    expect(planKind(year({ progress: { ...accxProgress, months: [wider, ...rest] } }))).toBeNull()
  })

  it('judges the open month by the part due by today', () => {
    const azar = months().months[8]
    expect([azar.plan, azar.goal, azar.gap]).toEqual([300, 180, 118 - 180])
    expect(monthFacts(azar, months(), WORDS).map((f) => f.label)).toEqual(['Drive-tested', 'Accepted', 'Plan', 'Plan by today', '62 behind'])
  })

  it('leaves months to be judged by what was drive-tested when there is none', () => {
    const model = months({ plan: null })
    expect(model.planned).toBe(false)
    expect(model.months[0].gap).toBe(160 - 210)
    expect(spoken('Farvardin 1405', monthFacts(model.months[0], model, WORDS))).toBe('Farvardin 1405. Drive-tested 210, Accepted 160, 50 more remaining.')
  })
})

describe('months', () => {
  it('are judged by nothing without a plan where only a plan counts', () => {
    const { months: [first] } = months({ plan: null, planOnly: true })
    expect([first.goal, first.gap]).toEqual([null, null])
  })

  it('start with the basket of day 1 for one contractor', () => {
    const { months: [first], basket } = months({ plan: 'contractor', basket: true })
    expect(basket).toBe(true)
    expect(first.first).toBe(remainingOf(accxDashboard.periods[0], 'village', 'villages').start)
  })

  it.each([0, 8])('at start + tested − accepted = the end (month %i)', (i) => {
    const month = months().months[i]
    expect(month.start + month.tested - month.done).toBe(month.end)
    const steps = stepsOf(month, { stream: 'village', basket: false })
    expect(steps.map((s) => s.name)).toEqual(['At start', 'Tested', 'Accepted', i === 8 ? 'Now' : 'At end'])
  })
})

describe('what is left', () => {
  it('is in six places, largest first, for both authorities', () => {
    const { title, lines } = causesOf(accxDashboard, 'village', 'villages')
    expect(title).toBe('Where it is stuck')
    expect(lines.map((l) => l.n)).toEqual([260, 212, 120, 95, 84, 38])
  })

  it('shows six reasons and the rest as Others for one authority', () => {
    const { title, lines } = causesOf(accxDashboard, 'ict', 'villages')
    expect(title).toBe('Why rejected')
    expect(lines).toHaveLength(7)
    expect(lines[6]).toMatchObject({ name: 'Others', n: 19, open: { root: 'rejected', base: [] } })
    expect(sum(lines.map((l) => l.n))).toBe(242)
  })

  it('keeps seven reasons as they are', () => {
    const rows = accxDashboard.remaining.village.by_authority.ict.slice(0, 7)
    const data = { ...accxDashboard, remaining: { ...accxDashboard.remaining, village: { by_authority: { ict: rows } } } }
    expect(causesOf(data, 'ict', 'villages').lines.map((l) => l.name)).not.toContain('Others')
  })

  it('keeps what has no date in a last column, and one line on its own', () => {
    const all = waitingOf(accxDashboard, 'village', 'villages', null)
    expect([all.bands.length, all.bands.at(-1).short, all.total]).toEqual([7, 'No date', 809])
    expect(sum(all.bands.at(-1).parts.map((p) => p.n))).toBe(12)
    const [first] = causesOf(accxDashboard, 'village', 'villages').lines
    const one = waitingOf(accxDashboard, 'village', 'villages', first)
    expect(one.bands[0].parts).toEqual([{ mark: 'waiting', label: 'No answer from either', n: Math.round((120 * 260) / 567) }])
  })
})

describe('the details', () => {
  const scope = { year: '1403', provinceId: 2, contractorId: null }
  const drill = { root: 'remaining', base: [], path: [{ key: 'province', value: '4' }], stream: 'ict' }

  it('ask for the page as it is filtered, plus the steps taken', () => {
    expect(drillParams(drill, scope)).toEqual({ year: '1403', province_id: 2, root: 'remaining', stream: 'ict', f: ['province:4'] })
  })

  it('keep to one CRA region', () => {
    expect(drillParams(drill, { craRegion: 'South East' })).toMatchObject({ cra_region: 'South East' })
  })

  it('leave the year out for what is left now and for one month', () => {
    expect(drillParams({ ...drill, today: true, base: ['sub:nf'] }, scope)).toEqual({ province_id: 2, root: 'remaining', stream: 'ict', f: ['sub:nf', 'province:4'] })
    expect(drillParams({ ...drill, period: '1403-05' }, scope)).toEqual({ province_id: 2, root: 'remaining', stream: 'ict', period: '1403-05', f: ['province:4'] })
  })

  it('use the names of the page', () => {
    expect(rowName('state', { key: 'ok' }, 'cra')).toBe('CRA approved')
    expect(rowName('sub', { key: 'nf', label: 'No answer yet' }, 'cra')).toBe('No answer yet')
    expect(rowName('age', { key: 'no_date', label: 'No start date' }, 'cra')).toBe('No start date')
    expect(rowName('province', { key: '4', label: 'کرمان' }, 'ict')).toBe('Kerman')
    expect(rowName('region', { key: 'South East', label: 'South East' }, 'cra')).toBe('South East')
  })
})
