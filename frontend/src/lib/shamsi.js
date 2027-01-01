/**
 * The Shamsi (Jalali) facts the interface needs on its own.
 *
 * The platform's rule is that one calendar implementation converts dates, and
 * it is the server's (core/jalali.py): two implementations that must agree is
 * a bug waiting to happen. So the browser converts for display only, with the
 * platform's own Intl, and the server reads and judges every date a person
 * enters.
 *
 * One exception (UEP-83): a calendar to pick a day from has to know how its
 * months lie. That arithmetic is at the end of this file and serves
 * ShamsiDateField alone. It never sends a converted date: the field still
 * sends "1405/10/01" and the server still decides. Both sides are tested
 * against shamsiMonths.json for every day of 1395 to 1410.
 */

// Shamsi month names in order, index 0 = month 1. The same list as
// core/jalali.SHAMSI_MONTHS; a name that disagreed would be a label, not a
// permission, and the server's name is what a response carries.
import { toLatinDigits, toPersianDigits } from './persianDigits'

export const SHAMSI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
]

/** In English, for the Insights pages; as core/jalali.SHAMSI_MONTHS_EN. */
export const SHAMSI_MONTHS_EN = [
  'Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar',
  'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand',
]

// Wide enough for historical letters and a few years of planning ahead.
export const FIRST_SHAMSI_YEAR = 1398
export const LAST_SHAMSI_YEAR = 1415

/** The Shamsi month name for 1..12, or the number itself if it is neither. */
export function shamsiMonthName(month) {
  return SHAMSI_MONTHS[Number(month) - 1] || String(month ?? '')
}

/** "مرداد 1405" — a period as a person reads it. */
export function periodLabel(year, month) {
  if (!year || !month) return ''
  return `${shamsiMonthName(month)} ${year}`
}

/**
 * Today's Shamsi year and month, or null if this browser cannot say.
 *
 * In the reader's own timezone, for the same reason todayIso() is (see
 * lib/dates.js): these are calendar days, and "today in UTC" names yesterday
 * in Tehran for three and a half hours every night.
 *
 * Returns null rather than a guess when the result is not a plausible Shamsi
 * year — which is what a runtime without the Persian calendar produces, a
 * Gregorian year wearing a Shamsi label. A null opens the month selector on
 * nothing and asks; a wrong default silently files against the wrong month.
 */
export function currentShamsiPeriod(now = new Date()) {
  let parts
  try {
    parts = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
      year: 'numeric',
      month: 'numeric',
    }).formatToParts(now)
  } catch {
    return null
  }
  const value = (type) => Number(parts.find((p) => p.type === type)?.value)
  const year = value('year')
  const month = value('month')
  if (!(year >= FIRST_SHAMSI_YEAR && year <= LAST_SHAMSI_YEAR)) return null
  if (!(month >= 1 && month <= 12)) return null
  return { year, month }
}

/** The Shamsi period immediately before this one. Mirrors jalali.previous_period. */
export function previousPeriod(year, month) {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 }
}

/** The Shamsi period immediately after this one. Mirrors jalali.next_period. */
export function nextPeriod(year, month) {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }
}

/**
 * The month a contractor is filing a plan for: the one after this one.
 *
 * A plan is submitted during the month before the month it covers, so opening
 * the form on today's month opens it on the one already being worked, which is
 * the month they cannot change. Null when this browser cannot say what today's
 * Shamsi month is — the picker then asks rather than guessing.
 */
export function planningPeriod(now = new Date()) {
  const current = currentShamsiPeriod(now)
  return current && nextPeriod(current.year, current.month)
}

/** Today's Shamsi day-of-month, or null if this browser cannot say. */
function todayShamsiDay(now) {
  let parts
  try {
    parts = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(now)
  } catch {
    return null
  }
  const value = (type) => Number(parts.find((p) => p.type === type)?.value)
  return { year: value('year'), month: value('month'), day: value('day') }
}

/**
 * How far a Shamsi month has run, for a pace marker on a within-month bar.
 *
 * Asks the platform's own Intl for today's day-of-month — the same
 * conversion `currentShamsiPeriod` uses — rather than a hard-coded leap-year
 * rule, and counts the days in the month by walking Gregorian time until the
 * Shamsi month changes, so it never disagrees with what Intl itself would say
 * about any day in that month.
 *
 * Returns null when `year`/`month` is not the month this browser calls
 * "now" — a pace marker only means something for the month in progress, and
 * a mismatch (a closed month, or a runtime with no Persian calendar) has
 * nothing honest to place on the bar.
 */
export function monthProgress(year, month, now = new Date()) {
  const today = todayShamsiDay(now)
  if (!today || today.year !== year || today.month !== month) return null

  const msDay = 24 * 60 * 60 * 1000
  let cursor = new Date(now.getTime() - (today.day - 1) * msDay)
  let elapsed = todayShamsiDay(cursor)
  let total = 0
  while (elapsed && elapsed.year === year && elapsed.month === month) {
    total += 1
    cursor = new Date(cursor.getTime() + msDay)
    elapsed = todayShamsiDay(cursor)
  }
  if (total === 0) return null
  return { elapsed: today.day, total, percent: (today.day / total) * 100 }
}

/**
 * A moment as a Shamsi calendar day in Persian digits -- "۱۴۰۵/۰۷/۰۱" -- or
 * null if this browser cannot say.
 *
 * Display only, like the defaults above: the Action Center receives ISO
 * timestamps and shows them, and nothing converted here is ever sent back.
 * The day is Tehran's, the same day the server's digest prints for the same
 * moment, so the board and the email never name different days.
 */
export function shamsiDayLabel(value) {
  const day = shamsiParts(value)
  return day && toPersianDigits(`${day.year}/${day.month}/${day.day}`)
}

/** "12 Azar 1405": the same day in English, for the Insights pages. */
export function shamsiDayLabelEn(value) {
  const day = shamsiParts(value)
  return day && `${Number(day.day)} ${SHAMSI_MONTHS_EN[Number(day.month) - 1]} ${day.year}`
}

/** A moment's Shamsi day in Tehran, month and day in two digits, or null. */
function shamsiParts(value) {
  if (value == null) return null
  const moment = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(moment.getTime())) return null
  let parts
  try {
    parts = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: 'Asia/Tehran',
    }).formatToParts(moment)
  } catch {
    return null
  }
  const part = (type) => parts.find((p) => p.type === type)?.value
  const year = Number(part('year'))
  if (!(year >= FIRST_SHAMSI_YEAR && year <= LAST_SHAMSI_YEAR)) return null
  return { year, month: part('month'), day: part('day') }
}

/**
 * "۲۹ مهر": a moment's Shamsi day and month, Tehran time, Persian digits --
 * or null if this browser cannot say. Built on shamsiDayLabel.
 */
export function shamsiDayMonthLabel(value) {
  const label = shamsiDayLabel(value)
  if (!label) return null
  const [, month, day] = label.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).split('/')
  return toPersianDigits(`${Number(day)} ${shamsiMonthName(Number(month))}`)
}

/**
 * "۱۷ مهر ۱۴۰۵" from the server's "1405-07-17": a label, not a conversion --
 * the server's calendar decided the day. Null for anything else.
 */
export function shamsiLongLabel(isoShamsi) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoShamsi || '')
  if (!m) return null
  const [, year, month, day] = m
  return toPersianDigits(`${Number(day)} ${shamsiMonthName(Number(month))} ${year}`)
}

/* ---- Calendar arithmetic, for ShamsiDateField only (see the top) ----
 *
 * A day is a whole number: days since Saturday 1 January 1600. Adding days
 * and finding a weekday are then plain sums, with no time zone in sight.
 */

const DAY_MS = 86400000
const DAY_ZERO = Date.UTC(1600, 0, 1)
/** 1 Farvardin 979, from which the 33-year leap cycle counts. */
const BASE_YEAR = 979
const BASE_DAY = 79
/** Days of the year before each month: six of 31, then of 30. */
const daysBefore = (month) => (month <= 7 ? (month - 1) * 31 : 186 + (month - 7) * 30)

/** The day number of 1 Farvardin. */
function newYear(year) {
  const y = year - BASE_YEAR
  return BASE_DAY + 365 * y + Math.floor(y / 33) * 8 + Math.floor((((y % 33) + 33) % 33 + 3) / 4)
}

/** @returns {number} the day number of a Shamsi date */
export const shamsiToDay = (year, month, day) => newYear(year) + daysBefore(month) + day - 1

/** @returns {{ year: number, month: number, day: number }} */
export function dayToShamsi(number) {
  let year = BASE_YEAR + Math.floor((number - BASE_DAY) / 365.2425)
  while (newYear(year + 1) <= number) year += 1
  while (newYear(year) > number) year -= 1
  const rest = number - newYear(year)
  const month = rest < 186 ? Math.floor(rest / 31) + 1 : Math.floor((rest - 186) / 30) + 7
  return { year, month, day: rest - daysBefore(month) + 1 }
}

/** 29, 30 or 31; Esfand has 30 in a leap year. */
export function shamsiMonthLength(year, month) {
  const next = nextPeriod(year, month)
  return shamsiToDay(next.year, next.month, 1) - shamsiToDay(year, month, 1)
}

/** 0 for Saturday, the first day of the week, to 6 for Friday. */
export const weekdayOf = (number) => ((number % 7) + 7) % 7

/** The same day `months` later (or earlier); a day that month does not have
 * becomes its last one. */
export function addShamsiMonths(number, months) {
  const { year, month, day } = dayToShamsi(number)
  const at = year * 12 + month - 1 + months
  const to = { year: Math.floor(at / 12), month: (at % 12) + 1 }
  return shamsiToDay(to.year, to.month, Math.min(day, shamsiMonthLength(to.year, to.month)))
}

/** The day number of an ISO (Gregorian) day, such as Tehran's today. */
export const isoToDay = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - DAY_ZERO) / DAY_MS)

/** And back: a day number as its ISO (Gregorian) day. */
export const dayToIso = (number) => new Date(DAY_ZERO + number * DAY_MS).toISOString().slice(0, 10)

const two = (n) => String(n).padStart(2, '0')

/** "1405/10/01": how a Shamsi day is typed, shown in a field and sent. */
export function formatShamsiInput(number) {
  const { year, month, day } = dayToShamsi(number)
  return `${year}/${two(month)}/${two(day)}`
}

/** "1405/10/01" as the ISO (Gregorian) day the server keeps, or ''. */
export function shamsiToIso(text) {
  const day = parseShamsiInput(text)
  return day === null ? '' : new Date(DAY_ZERO + day * DAY_MS).toISOString().slice(0, 10)
}

/** "1405/08/28" for a Gregorian day or a moment: how UEP writes the day of a
 * letter, and what the date field holds. Display only; the server does the
 * conversion that counts. */
export function shamsiDay(value) {
  if (!value) return ''
  const moment = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value
  return toLatinDigits(shamsiDayLabel(moment) || '')
}

/** What was typed, as the field shows it: Latin digits and slashes only. */
export const tidyShamsiInput = (text) => toLatinDigits(text).replace(/[-.]/g, '/').replace(/[^\d/]/g, '')

/** The day number of "1405/10/01", or null when no such day exists. */
export function parseShamsiInput(text) {
  const found = /^(1[34]\d\d)\/(\d{1,2})\/(\d{1,2})$/.exec(tidyShamsiInput(text ?? ''))
  if (!found) return null
  const [year, month, day] = found.slice(1).map(Number)
  if (month < 1 || month > 12 || day < 1 || day > shamsiMonthLength(year, month)) return null
  return shamsiToDay(year, month, day)
}

/** What is wrong with a typed day, or '' (also for an empty field). */
export function shamsiInputError(text, today) {
  if (!text?.trim()) return ''
  const day = parseShamsiInput(text)
  if (day === null) return 'Write it as 1405/10/01'
  return day > today ? 'This day is in the future' : ''
}
