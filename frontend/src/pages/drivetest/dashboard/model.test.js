import { describe, expect, it } from 'vitest'
import { doneInMonth, siteListFor } from './model'

const scope = { year: '1405', currentYear: 1405, provinceId: null, contractorId: null }

describe('siteListFor', () => {
  it('opens one month of DT done as the delivered list', () => {
    const f = doneInMonth({ year: 1405, month: 9, label: 'Azar 1405' })
    expect(f.value).toBe('1405-09')
    expect(siteListFor('dtdone', [f], scope)).toBe('/drive-test/sites?bucket=delivered&year=1405&month=9')
  })

  it('offers no list it cannot match: a year tested, time on air or a past year', () => {
    expect(siteListFor('dtdone', [{ key: 'year_tested', value: '1404' }], scope)).toBeNull()
    expect(siteListFor('pending', [{ key: 'time_on_air', value: 'lt_1m' }], scope)).toBeNull()
    expect(siteListFor('dtdone', [], { ...scope, year: '1403' })).toBeNull()
  })

  it('keeps the plain DT done list for the current year', () => {
    expect(siteListFor('dtdone', [], scope)).toBe('/drive-test/sites?bucket=done')
  })
})
