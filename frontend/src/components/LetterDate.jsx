import { formatGregorian } from '../lib/dates'
import { shamsiDay } from '../lib/shamsi'

/**
 * An ICT or CRA letter's date as it is written on the letter (UEP-16 §3
 * Dates): Shamsi, "1405/07/22", with the Gregorian day on hover. Every other
 * date in UEP stays Gregorian.
 *
 * `shamsi` is the server's own "1405/07/22"; `iso` the stored Gregorian day.
 */
export default function LetterDate({ shamsi, iso, fallback = '—', className }) {
  const label = shamsi || shamsiDay(iso)
  if (!label) return fallback
  return <span className={className} title={formatGregorian(iso) ?? undefined}>{label}</span>
}
