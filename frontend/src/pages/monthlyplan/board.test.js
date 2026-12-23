import { describe, expect, it } from 'vitest'
import { paceOf } from './board'

describe('paceOf', () => {
  it('is late when the month will end under its PIP at this pace', () => {
    expect(paceOf(10, 30, { day: 15, days: 30 })).toMatchObject({ end: 20, late: true })
    expect(paceOf(15, 30, { day: 15, days: 30 })).toMatchObject({ end: 30, late: false })
    expect(paceOf(0, null, { day: 15, days: 30 }).late).toBe(false)
  })
})
