import { FIRST_SHAMSI_YEAR, LAST_SHAMSI_YEAR, SHAMSI_MONTHS_EN } from '../../lib/shamsi'

/** A Shamsi month of the planning pages is `{ year, month }`; months are in
 * English, as on the Insights pages. */
export const monthEn = (month) => SHAMSI_MONTHS_EN[month - 1] ?? ''

/** The month in the address (?year&month), or null. */
export function periodOf(params) {
  const year = Number(params.get('year'))
  const month = Number(params.get('month'))
  return year >= FIRST_SHAMSI_YEAR && year <= LAST_SHAMSI_YEAR && SHAMSI_MONTHS_EN[month - 1] ? { year, month } : null
}
