// The numbers of the Drive test dashboard (UEP-74).
import { describe, expect, it } from 'vitest'
import { allYears, dtxContractor, dtxDashboard, pastYear } from '../../../../e2e/dtxFixtures.js'
import { spoken } from '../../../components/insights-kit/periods'
import {
  namedNote, sitesOf,
  OTHERS, allYearsMonth, doneInMonth, drillParams, inState, monthFacts, monthModel, problematic, reasonsOf, rowName,
  siteListFor, stepsOf, totalSelection, totalsOf, waitingOf,
} from './model'

const scope = { year: undefined, provinceId: null, contractorId: null }
const sum = (list) => list.reduce((a, b) => a + b, 0)
const reasons = (rows) => ({ pending: { categories: rows.map(([name, sites, villages]) => ({ name, sites, villages })) } })

describe('totals', () => {
  it('counts sites first and never writes a percentage', () => {
    const { lead, whole, parts, linked } = totalsOf(dtxDashboard)
    expect(linked).toBe(true)
    expect(whole).toMatchObject({ value: 793, unit: 'sites', second: '1,824 villages', quiet: true })
    expect(sum(parts.map((p) => p.value))).toBe(whole.value)
    expect(parts.map((p) => p.name)).toEqual(['Ongoing', 'Problematic', 'Not started'])
    expect([...lead, whole, ...parts].map((p) => p.label).join()).not.toContain('%')
  })

  it('has no sum in a past year: the parts are of now', () => {
    const { parts, linked } = totalsOf(pastYear(dtxDashboard, 1404))
    expect(linked).toBe(false)
    expect(parts.map((p) => p.line)).toEqual([false, false, false])
    expect(parts.map((p) => p.label.split(':')[0])).toEqual(['Ongoing now', 'Problematic now', 'Not started now'])
  })
})

describe('month by month', () => {
  const model = monthModel(dtxDashboard, 'sites')

  it('misses the plan in a closed month, and only the part due by today in the open one', () => {
    expect(model.planned).toBe(true)
    expect(model.months[0]).toMatchObject({ plan: 140, goal: 140, done: 96, gap: -44 })
    // Day 18 of 30 of a plan of 215.
    expect(model.months[8]).toMatchObject({ plan: 215, goal: 129, done: 82, gap: -47 })
    expect(model.months[9]).toMatchObject({ plan: 220, goal: null, gap: null })
  })

  it.each([
    ['villages', dtxDashboard, 'villages'],
    ['one province', { ...dtxDashboard, plan_available: false }, 'sites'],
    ['no approved plan', { ...dtxDashboard, periods: dtxDashboard.periods.map((p) => ({ ...p, plan: null })) }, 'sites'],
  ])('has no plan and nothing missed for %s', (_, data, unit) => {
    const none = monthModel(data, unit)
    expect(none.planned).toBe(false)
    expect(none.months.every((m) => m.plan == null && m.gap == null)).toBe(true)
  })

  it('does not judge the open year', () => {
    const { months } = monthModel(allYears(dtxDashboard), 'sites')
    expect(months.map((m) => m.short)).toEqual(['1397', '1398', '1399', '1400', '1401', '1402', '1403', '1404', '1405'])
    expect(months[7].gap).toBe(190 - 200)
    expect(months[8]).toMatchObject({ plan: 200, goal: null, gap: null })
  })

  it('says a month in words', () => {
    expect(spoken('Farvardin 1405', monthFacts(model.months[0], model, false)))
      .toBe('Farvardin 1405. On air 128, Drive-tested 96, Plan 140, 44 missed, Pending at the end 832.')
    expect(spoken('Azar 1405', monthFacts(model.months[8], model, false))).toContain('Plan 215, Plan by today 129, 47 behind, Pending now')
    expect(spoken('Dey 1405', monthFacts(model.months[9], model, false))).toBe('Dey 1405. Plan 220.')
    expect(spoken('Farvardin 1405', monthFacts(model.months[0], model, true))).toContain('Gap since the start 832, Gap of this month +32')
  })

  it('draws the basket for one contractor', () => {
    const own = monthModel(dtxContractor, 'sites')
    expect(own.basket).toBe(true)
    expect(own.months[0]).toMatchObject({ first: 96, done: 22 })
    expect(spoken('', monthFacts(own.months[2], own, false))).toContain('Basket on day 1 103, New 34, Drive-tested 25, Moved to another contractor 3')
    expect(spoken('', monthFacts(own.months[0], own, false))).not.toContain('Moved')
  })
})

describe('the month card', () => {
  const closes = (steps) => {
    const n = Object.fromEntries(steps.map((s) => [s.key, s.to - s.from]))
    expect((n.start ?? 0) + n.came - n.tested - (n.moved ?? 0)).toBe(n.now)
  }

  it('goes from the start to now', () => {
    const { months } = monthModel(dtxDashboard, 'sites')
    const steps = stepsOf(months[8])
    expect(steps.map((s) => [s.name, s.text])).toEqual([['At start', '911'], ['On air', '+64'], ['Tested', '−82'], ['Now', '893']])
    expect(stepsOf(months[0]).at(-1).name).toBe('At end')
    closes(steps)
  })

  it('shows Moved only above 0, and always closes', () => {
    const model = monthModel(dtxContractor, 'sites')
    expect(stepsOf(model.months[0], model).map((s) => s.name)).toEqual(['Basket', 'New', 'Tested', 'At end'])
    expect(stepsOf(model.months[2], model).map((s) => s.name)).toEqual(['Basket', 'New', 'Tested', 'Moved', 'At end'])
    model.months.filter((m) => !m.future).forEach((m) => closes(stepsOf(m, model)))
  })

  it('has no start for all years', () => {
    expect(stepsOf(allYearsMonth(dtxDashboard, 'sites')).map((s) => [s.name, s.text]))
      .toEqual([['On air', '6,579'], ['Tested', '−5,786'], ['Now', '793']])
  })
})

describe('why problematic', () => {
  it('shows up to six reasons, largest first in the chosen unit', () => {
    const data = reasons([['MS', 9, 10], ['Parked', 5, 30], ['Uncategorized', 1, 2]])
    expect(reasonsOf(data, 'sites').map((l) => l.name)).toEqual(['MS', 'Parked', 'Uncategorized'])
    expect(reasonsOf(data, 'villages').map((l) => l.name)).toEqual(['Parked', 'MS', 'Uncategorized'])
    expect(reasonsOf(dtxDashboard, 'sites')).toHaveLength(6)
    expect(reasonsOf(reasons([]), 'sites')).toEqual([])
  })

  it('keeps five and adds the rest up as Others', () => {
    const lines = reasonsOf(reasons(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name, i) => [name, 10 - i, 1])), 'sites')
    expect(lines.map((l) => l.name)).toEqual(['a', 'b', 'c', 'd', 'e', 'Others'])
    expect(lines.at(-1)).toMatchObject({ key: OTHERS, n: 5 + 4, opens: true })
  })
})

describe('a month name under its column', () => {
  it('is cut in English and whole in Persian', () => {
    const named = (label) => ({ ...dtxDashboard, periods: [{ ...dtxDashboard.periods[0], label }] })
    expect(monthModel(named('Shahrivar 1405'), 'sites').months[0].short).toBe('Sha')
    expect(monthModel(named('شهریور 1405'), 'sites').months[0].short).toBe('شهریور')
  })
})

describe('waiting time', () => {
  it('counts everything pending, or one reason, with the undated in a column of their own', () => {
    const all = waitingOf(dtxDashboard, 'sites', null)
    expect(all.bands).toHaveLength(7)
    expect(all.bands.at(-1)).toMatchObject({ key: 'no_date', short: 'No date' })
    expect(all.total).toBe(sum(all.bands.flatMap((b) => b.parts.map((p) => p.n))))
    const one = waitingOf(dtxDashboard, 'sites', 'MS')
    expect(one.bands[0].parts).toEqual([{ mark: 'rejected', label: 'MS', n: 2 }])
  })
})

describe('the details panel', () => {
  it('asks for what a total counts; the parts of a past year are of now', () => {
    const past = { ...scope, year: '1403', contractorId: 2 }
    expect(drillParams(totalSelection('dtdone'), past)).toEqual({ year: '1403', contractor_id: 2, root: 'dtdone', f: [] })
    expect(drillParams(totalSelection('ns'), past)).toEqual({ contractor_id: 2, root: 'pending', f: ['state:ns'] })
    expect(drillParams(problematic('MS'), scope).f).toEqual(['state:pr', 'category:MS'])
  })

  it('says Drive-tested, not DT done', () => {
    expect(rowName('state', { key: 'dn', label: 'DT done' })).toBe('Drive-tested')
    expect(rowName('province', { key: '1', label: 'Kerman' })).toBe('Kerman')
  })
})

describe('the site IDs of the panel', () => {
  const site = { id: 7, site_code: 'E1000', province: 'کرمان', days: 1, tested_on: null }
  it('says how long a site has waited, or when it was tested', () => {
    const lines = sitesOf({ sites: [site, { ...site, id: 8, site_code: null, days: null, tested_on: '2026-12-04' }, { ...site, id: 9, days: null }] })
    expect(lines.map(({ code, place, aside }) => [code, place, aside])).toEqual([['E1000', 'Kerman', '1 day'], ['No site ID', 'Kerman', '4 Dec 2026'], ['E1000', 'Kerman', '']])
  })
  it('says which ones they are only when there are more', () => {
    expect(namedNote({ sites: [site], count: { sites: 1 } }, 'pending')).toBe('')
    expect(namedNote({ sites: [site], count: { sites: 1200 } }, 'dtdone')).toBe('The 1 latest of 1,200 sites.')
  })
})

describe('siteListFor', () => {
  const list = (root, filters, changes) => siteListFor({ root, filters }, { ...scope, ...changes }, 1405)

  it('opens one month of drive tests as the delivered list', () => {
    const f = doneInMonth({ year: 1405, month: 9, label: 'Azar 1405' })
    expect(f.value).toBe('1405-09')
    expect(list('dtdone', [f])).toBe('/drive-test/sites?bucket=delivered&year=1405&month=9')
  })

  it('offers no list it cannot match: a year tested, time on air or a past year', () => {
    expect(list('dtdone', [{ key: 'year_tested', value: '1404' }])).toBeNull()
    expect(list('pending', [{ key: 'time_on_air', value: 'lt_1m' }])).toBeNull()
    expect(list('dtdone', [], { year: '1403' })).toBeNull()
  })

  it('keeps the plain lists for the current year, and what is pending now beside a past one', () => {
    expect(list('dtdone', [])).toBe('/drive-test/sites?bucket=done')
    expect(list('pending', [inState('ns')])).toBe('/drive-test/sites?bucket=not_started')
    expect(siteListFor(problematic('MS'), { ...scope, year: '1403' }, 1405)).toBe('/drive-test/sites?bucket=problematic&category=MS')
  })
})
