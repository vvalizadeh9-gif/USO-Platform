// UEP-35: the letter number and letter date checks, in words for the person.
// The server checks both again (acceptance_letters.py).
import { parseDtDate } from './dtDate'
import { toLatinDigits } from './persianDigits'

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

/** `text` as typed or picked (28 Nov 2026, 2026-11-28, 28/11/2026);
 * `todayIso` is Tehran's today. The DT-date floor is the server's check. */
export function letterDateError(text, todayIso) {
  if (!String(text || '').trim()) return 'Pick the letter date.'
  const iso = parseDtDate(text)
  if (!iso) return 'Use a date like 28 Nov 2026, or pick one.'
  if (todayIso && iso > todayIso) return 'The letter date can’t be in the future.'
  return null
}

/** The ISO date the server receives (UEP-35: Gregorian), or ''. */
export const letterDateIso = (text) => parseDtDate(text) || ''
