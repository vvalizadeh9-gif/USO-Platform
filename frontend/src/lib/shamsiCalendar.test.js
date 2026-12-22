// The calendar arithmetic of ShamsiDateField, against the server's calendar:
// shamsiMonths.json is checked against core/jalali by
// backend/tests/test_shamsi_months.py, day by day, for the same years.
import { describe, expect, it } from 'vitest'
import vectors from './shamsiMonths.json'
import {
  addShamsiMonths, dayToShamsi, formatShamsiInput, isoToDay, parseShamsiInput, shamsiInputError,
  shamsiMonthLength, shamsiToDay, tidyShamsiInput, weekdayOf,
} from './shamsi'

const TODAY = shamsiToDay(1405, 10, 1)

describe('every day of 1395 to 1410', () => {
  it('has the server’s date, both ways', () => {
    let number = isoToDay(vectors.first_day)
    vectors.days_in_month.forEach((months, i) => months.forEach((length, j) => {
      const [year, month] = [vectors.first_year + i, j + 1]
      expect(shamsiMonthLength(year, month)).toBe(length)
      for (let day = 1; day <= length; day += 1, number += 1) {
        if (shamsiToDay(year, month, day) !== number) throw new Error(`${year}/${month}/${day}`)
        expect(dayToShamsi(number)).toEqual({ year, month, day })
      }
    }))
  })
})

describe('the week', () => {
  it('starts on Saturday', () => {
    expect(weekdayOf(isoToDay('2026-12-19'))).toBe(0)
    expect(weekdayOf(isoToDay('2026-12-22'))).toBe(3)
    expect(weekdayOf(isoToDay('2026-12-25'))).toBe(6)
  })
})

describe('moving by months', () => {
  const move = (from, months) => formatShamsiInput(addShamsiMonths(parseShamsiInput(from), months))
  it('keeps the day, or takes the last one the month has', () => {
    expect(move('1405/06/31', 1)).toBe('1405/07/30')
    expect(move('1403/11/30', 1)).toBe('1403/12/30')
    expect(move('1404/11/30', 1)).toBe('1404/12/29')
    expect(move('1403/12/30', 12)).toBe('1404/12/29')
  })
  it('crosses the year', () => {
    expect(move('1405/01/15', -1)).toBe('1404/12/15')
    expect(move('1405/12/15', 1)).toBe('1406/01/15')
  })
})

describe('a typed day', () => {
  it('takes Persian and Arabic digits, dashes and dots', () => {
    expect(tidyShamsiInput('۱۴۰۵-۱۰-۰۱')).toBe('1405/10/01')
    expect(formatShamsiInput(parseShamsiInput('١٤٠٥.١٠.١'))).toBe('1405/10/01')
  })
  it('refuses a day that does not exist', () => {
    expect(parseShamsiInput('1404/12/30')).toBeNull()
    expect(parseShamsiInput('1403/12/30')).not.toBeNull()
    expect(parseShamsiInput('1405/07/31')).toBeNull()
    expect(parseShamsiInput('1405/13/01')).toBeNull()
    expect(parseShamsiInput('1405/10')).toBeNull()
    expect(parseShamsiInput(undefined)).toBeNull()
  })
  it('says what is wrong in words', () => {
    expect(shamsiInputError('', TODAY)).toBe('')
    expect(shamsiInputError('1405/10', TODAY)).toBe('Write it as 1405/10/01')
    expect(shamsiInputError('1405/10/02', TODAY)).toBe('This day is in the future')
    expect(shamsiInputError('1405/10/01', TODAY)).toBe('')
  })
})
