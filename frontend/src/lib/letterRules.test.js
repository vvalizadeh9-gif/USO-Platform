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
  it('reads the three typed forms, refuses the future, and sends ISO', () => {
    expect(letterDateError('', '2026-12-01')).toBe('Pick the letter date.')
    expect(letterDateError('31 Feb 2026', '2026-12-01')).toMatch(/Use a date like/)
    expect(letterDateError('2 Dec 2026', '2026-12-01')).toMatch(/future/)
    expect(letterDateError('28/11/2026', '2026-12-01')).toBeNull()
    expect(letterDateIso('28 Nov 2026')).toBe('2026-11-28')
    expect(letterDateIso('nonsense')).toBe('')
  })
})
