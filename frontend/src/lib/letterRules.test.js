import { describe, expect, it } from 'vitest'
import { letterDateError, letterDateIso, letterNumberError } from './letterRules'

describe('letter number (UEP-35)', () => {
  it('needs a value with a digit, in plain characters, 30 at most', () => {
    expect(letterNumberError('')).toBe('Enter the letter number.')
    expect(letterNumberError('   ')).toBe('Enter the letter number.')
    expect(letterNumberError('9870')).toBeNull()
    expect(letterNumberError('۱۴۰۵/۱۲۳/ص')).toBeNull()
    expect(letterNumberError('ICT-9870.2')).toBeNull()
    expect(letterNumberError('#9870')).toMatch(/Use only/)
    expect(letterNumberError('abc')).toMatch(/digit/)
    expect(letterNumberError('1'.repeat(31))).toMatch(/30 characters/)
  })
})

describe('letter date (UEP-35)', () => {
  it('reads a Shamsi day, refuses the future, and sends ISO', () => {
    expect(letterDateError('', '2026-12-01')).toBe('Pick the letter date.')
    expect(letterDateError('1405/13/01', '2026-12-01')).toMatch(/Write it as 1405/)
    expect(letterDateError('1405/09/11', '2026-12-01')).toMatch(/future/)
    expect(letterDateError('۱۴۰۵/۰۹/۰۷', '2026-12-01')).toBeNull()
    expect(letterDateIso('1405/09/07')).toBe('2026-11-28')
    expect(letterDateIso('nonsense')).toBe('')
  })
})
