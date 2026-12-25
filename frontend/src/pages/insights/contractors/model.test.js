import { describe, expect, it } from 'vitest'
import { chosenId, lateRows, monthRows, readView, writeView } from './model'

const data = {
  contractors: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }],
  steps: { dt: { rows: [{ id: 1, total: 10, done: 5, late: 1, waiting: 5 }, { id: 2, total: 4, done: 1, late: 3, waiting: 3 }] } },
  months: [{ year: 1405, month: 6, recorded: { dt: true, ict: false } }, { year: 1405, month: 7, recorded: { dt: true, ict: true } }],
  monthly: {
    dt: { 1: { done: [2, 3], plan: [5, null] }, 2: { done: [1, 4], plan: [null, null] } },
    ict: { 1: { done: [0, 2], plan: [null, 1] }, 2: { done: [0, 0], plan: [null, null] } },
  },
}

describe('Contractors model', () => {
  it('puts the most late first', () => {
    expect(lateRows(data, 'dt').map((r) => r.name)).toEqual(['B', 'A'])
  })

  it('adds up every contractor, and keeps no plan as no plan', () => {
    const [six, seven] = monthRows(data, 'dt', null)
    expect([six.done, six.plan, six.missed]).toEqual([3, 5, 2])
    expect([seven.done, seven.plan, seven.missed, seven.open]).toEqual([7, null, 0, true])
  })

  it('says nothing was done only where it was recorded', () => {
    expect(monthRows(data, 'ict', 1).map((r) => r.done)).toEqual([null, 2])
  })

  it('reads and writes the address', () => {
    expect(readView(new URLSearchParams('view=nonsense&contractor=2'))).toEqual({ view: 'progress', who: '2' })
    expect(writeView({ view: 'progress', who: '' })).toEqual({})
    expect(chosenId(data, '2')).toBe(2)
    expect(chosenId(data, '9')).toBeNull()
  })
})
