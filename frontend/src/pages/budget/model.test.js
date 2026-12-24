import { describe, expect, it } from 'vitest'
import { budgetSample } from '../../test/budgetSample'
import { STEPS, add, biggest, firstYear, gapsOf, keysOf, provincesOf, says, sumOf, together, viewOf } from './model'

const data = budgetSample(), view = viewOf(data)
const shown = (...keys) => STEPS.filter((s) => keys.includes(s.key))

describe('gaps', () => {
  it('add up from the allocated budget to the last ticked amount', () => {
    const gaps = gapsOf({ ...view, shown: shown('air', 'dt', 'ok', 'dep') })
    expect(add(gaps.map((g) => add(g.years)))).toBeCloseTo(view.allocated - data.steps.total.dep, 3)
  })
  it('compare assigned with the allocated budget only', () => {
    const [assigned, used] = gapsOf({ ...view, shown: shown('asg', 'air') })
    view.rows.forEach((r, i) => {
      expect(assigned.years[i]).toBe(r.budget - view.steps.years.asg[i])
      expect(used.years[i]).toBe(r.budget - view.steps.years.air[i])
    })
  })
  it('name the biggest one', () => {
    const only = { ...view, shown: shown('air', 'ok') }
    const gap = gapsOf(only)[1]
    expect(says(only)).toBe(`Biggest gap: ${view.years[biggest(gap)]}, 12.0 T not accepted`)
    expect(biggest({ years: [10, 20] })).toBe(-1)
  })
  it('still say something with nothing ticked', () => {
    expect(says({ ...view, shown: [] })).toBe('112.0 T allocated in 10 years')
    expect(keysOf({ ...view, shown: [] })).toEqual([['line', 'Allocated']])
  })
})

it('opens with this year, or the last allocated one before it', () => {
  expect(firstYear(data)).toBe(1405)
  expect(firstYear({ years: [1402, 1403], current_year: 1405 })).toBe(1403)
  expect(firstYear({ years: [1406], current_year: 1405 })).toBe(1406)
})

describe('provinces', () => {
  it('are all on the list, and add up to the year', () => {
    const list = provincesOf(data.provinces, 7)
    expect(list).toHaveLength(31)
    expect(together(list).air).toBeCloseTo(view.steps.years.air[7], 3)
    expect(sumOf(provincesOf(data.provinces, null), 'air')).toBeCloseTo(data.steps.total.air, 3)
  })
  it('keep one the map does not know', () => {
    const list = provincesOf({ Elsewhere: data.provinces['کرمان'] }, null)
    expect(list.at(-1)).toMatchObject({ name: 'Elsewhere', air: data.provinces['کرمان'].total.air })
  })
})
