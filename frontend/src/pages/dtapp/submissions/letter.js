import { tehranTodayIso } from '../../../lib/dtDate'
import { extOf, MAX_FILE_MB } from '../../../lib/letterFiles'
import { isoToDay, parseShamsiInput, shamsiInputError } from '../../../lib/shamsi'
import { shamsiDay } from './format'

/** @typedef {{ no: string, date: string, file: File | null, error: string }} LetterForm
 *   date: Shamsi, "1405/10/01". error: why the last file was not taken. */

/** What the server takes for a letter (evidence_store.store_letter). */
const TYPES = ['pdf', 'png', 'jpg', 'jpeg', 'webp']
export const ACCEPT = TYPES.map((type) => `.${type}`).join(',')

/** @param {{ no?: string, date?: string } | null} [saved] @returns {LetterForm} */
export const newLetter = (saved) => ({ no: saved?.no ?? '', date: shamsiDay(saved?.date), file: null, error: '' })

export function letterFileProblem(file) {
  if (!TYPES.includes(extOf(file.name))) return 'Choose a PDF or a picture'
  return file.size > MAX_FILE_MB * 1024 * 1024 ? `The file is over ${MAX_FILE_MB} MB` : ''
}

export const hasDay = (letter) => parseShamsiInput(letter.date) !== null && !shamsiInputError(letter.date, isoToDay(tehranTodayIso()))

/** Only the MTN letter must have a number: it is what sends the batch. */
export const canSend = (letter) => letter.no.trim() !== '' && hasDay(letter)

/** @param {LetterForm} letter @param {{ no?: string, date?: string }} saved */
export const isChanged = (letter, saved) => letter.no.trim() !== (saved.no ?? '') || letter.date !== shamsiDay(saved.date)
