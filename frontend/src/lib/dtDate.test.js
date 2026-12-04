// The drive-test date rules (UEP-34).
import { describe, expect, it } from 'vitest'
import { dtDateError, formatDtDate, parseDtDate, relativeDay, tehranDayOf, tehranTodayIso } from './dtDate'

describe('parseDtDate', () => {
  it.each(['28 Nov 2026', '28 november 2026', '28 Nov. 2026', '2026-11-28', '28/11/2026', ' 28/11/2026 '])('reads %s', (text) => {
    expect(parseDtDate(text)).toBe('2026-11-28')
  })

  it.each(['', '11/28/2026', '31/02/2026', '28 Nvv 2026', '28 Nov', '1405/08/21'])('refuses "%s"', (text) => {
    expect(parseDtDate(text)).toBeNull()
  })
})

describe('the rules', () => {
  const limits = { today: '2026-12-01', onAir: '2026-10-05' }

  it('allows today and the on-air day, and nothing outside them', () => {
    expect(dtDateError('1 Dec 2026', limits)).toBe('')
    expect(dtDateError('5 Oct 2026', limits)).toBe('')
    expect(dtDateError('2 Dec 2026', limits)).toBe("The date can't be in the future")
    expect(dtDateError('4 Oct 2026', limits)).toBe("The date can't be before on air (5 Oct 2026)")
  })

  it('sets no lower bound for a site with no on-air date', () => {
    expect(dtDateError('1 Jan 2020', { today: '2026-12-01', onAir: null })).toBe('')
  })

  it('names the day relative to today', () => {
    expect(['2026-12-01', '2026-11-30', '2026-11-28'].map((d) => relativeDay(d, '2026-12-01')))
      .toEqual(['Today', 'Yesterday', '3 days ago'])
  })

  it('formats September as Sep', () => {
    expect(formatDtDate('2026-09-05')).toBe('5 Sep 2026')
  })

  it('takes today and a server time from Tehran’s calendar', () => {
    expect(tehranTodayIso(new Date('2026-11-30T20:31:00Z'))).toBe('2026-12-01')
    expect(tehranDayOf('2026-11-30T21:00:00')).toBe('2026-12-01')
    expect(tehranDayOf(null)).toBeNull()
  })
})
