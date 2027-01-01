// Days in words, for the pages that stand on days: a day is a number (see
// lib/shamsi.js), the words are the Gregorian day and the Shamsi one.
import { SHAMSI_MONTHS_EN, dayToIso, dayToShamsi, isoToDay } from './shamsi'

const words = (options) => {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options })
  return (day) => format.format(new Date(`${dayToIso(day)}T00:00:00Z`))
}

/** "2 Dec", "Wednesday 2 Dec". */
const shortMonth = words({ month: 'short' })
export const dayMonth = (day) => `${Number(dayToIso(day).slice(8))} ${shortMonth(day)}`
const longWeekday = words({ weekday: 'long' })
export const longDay = (day) => `${longWeekday(day)} ${dayMonth(day)}`
/** "11 Azar" */
export const shamsiDayMonth = (day) => {
  const { month, day: date } = dayToShamsi(day)
  return `${date} ${SHAMSI_MONTHS_EN[month - 1]}`
}
/** "26 Nov to 2 Dec", or one day alone. */
export const spanWords = (from, to, say = dayMonth) => (from === to ? say(from) : `${say(from)} to ${say(to)}`)

const ISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' })
const CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** The Tehran day and clock of a moment the server sent. */
export const dayOfMoment = (moment) => isoToDay(ISO.format(new Date(moment)))
export const clockOfMoment = (moment) => CLOCK.format(new Date(moment))

/** An ISO day from an address as a day number, or null. */
export const readDay = (text) => (/^\d{4}-\d{2}-\d{2}$/.test(text ?? '') && !Number.isNaN(Date.parse(text)) ? isoToDay(text) : null)
