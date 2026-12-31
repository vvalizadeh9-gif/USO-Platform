// The way of one batch's letters, as plain data. Letter 1 goes from MTN to ICT
// HQ. Letter 2 is one letter of ICT HQ with two readers, its provinces and CRA
// HQ. Letter 3 goes from CRA HQ to its regions.
import { shamsiDayLabelEn } from '../../lib/shamsi'

export const LETTERS = Object.freeze([
  { kind: 'mtn', name: 'MTN to ICT HQ', place: 'ICT HQ' },
  { kind: 'ict', name: 'ICT HQ to CRA HQ and ICT provinces', place: 'ICT provinces' },
  { kind: 'cra', name: 'CRA HQ to CRA regions', place: 'CRA regions' },
])

/** Has the letter gone? The first one went when the batch was marked as sent,
 * also while its number and date are still to come. */
export const hasGone = (letters, kind) => Boolean(letters?.[kind]?.date || (kind === 'mtn' && letters?.sent_on))

/** How many of the three letters went, in their order: 0 to 3. */
export const lettersGone = (letters) => LETTERS.filter(({ kind }) => hasGone(letters, kind)).length

/** The step to do next, or null when all three went. */
export const nextLetter = (letters) => LETTERS.find(({ kind }) => !hasGone(letters, kind))?.kind ?? null

export const letterDay = (letters, kind) => shamsiDayLabelEn(letters?.[kind]?.date ?? (kind === 'mtn' ? letters?.sent_on : null))

/** "9140, 2 Dey 1405", or what is missing. */
export function letterWords(letters, kind) {
  if (!hasGone(letters, kind)) return 'Not yet'
  return [letters[kind]?.no, letterDay(letters, kind)].filter(Boolean).join(', ')
}
