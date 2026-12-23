// UEP-35: the letter number and letter date checks, in words for the person.
// The server checks both again (acceptance_letters.py).
import { toLatinDigits } from './persianDigits'
import { shamsiToIso } from './shamsi'

export const LETTER_NO_MAX = 30

/** Letters (Persian or Latin), digits, spaces and / - . only. */
const LETTER_NO_CHARS = /^[\p{L}\p{N} /.-]+$/u

export function letterNumberError(value) {
  const text = String(value || '').trim()
  if (!text) return 'Enter the letter number.'
  if (text.length > LETTER_NO_MAX) return `Keep it to ${LETTER_NO_MAX} characters or fewer.`
  if (!LETTER_NO_CHARS.test(text)) return 'Use only letters, digits, spaces, “/”, “-” or “.”.'
  if (!/\p{N}/u.test(toLatinDigits(text))) return 'A letter number needs at least one digit.'
  return null
}

/** `text` as typed or picked in the letter's own calendar (1405/10/01);
 * `todayIso` is Tehran's today. The DT-date floor is the server's check. */
export function letterDateError(text, todayIso) {
  if (!String(text || '').trim()) return 'Pick the letter date.'
  const iso = shamsiToIso(text)
  if (!iso) return 'Write it as 1405/10/01, or pick a day.'
  if (todayIso && iso > todayIso) return 'The letter date can’t be in the future.'
  return null
}

/** The ISO date the server receives (UEP-35: Gregorian), or ''. */
export const letterDateIso = (text) => shamsiToIso(text)
