// Correcting a confirmed result (Acceptance, History): what the form starts
// with, what still stops it, and the request. The server keeps the old values
// and checks who may correct what.
import { letterDateIso } from '../../lib/letterRules'
import { shamsiDay } from '../../lib/shamsi'
import { letterProblems, reasonBody } from './formModel'
import { hasRejection } from './villageModel'

/** The form as the filing stands now. `reason`: why it is corrected. */
export const blankCorrection = (filing) => ({
  picks: Object.fromEntries(filing.techs.map(({ tech, result }) => [tech, result])),
  category: filing.category ?? '', owner: filing.owner_role ?? '',
  no: filing.letter_no ?? '', date: shamsiDay(filing.letter_date), comment: filing.comment ?? '', reason: '',
})

const FIELDS = ['no', 'date', 'comment', 'category', 'owner']
const hasNewValue = (form, was) => FIELDS.some((key) => form[key].trim() !== was[key].trim())
  || Object.keys(was.picks).some((tech) => form.picks[tech] !== was.picks[tech])

/** Whether anything was typed, the reason included. */
export const isTouched = (form, was) => hasNewValue(form, was) || Boolean(form.reason.trim())

function rejectionProblems(form) {
  if (!hasRejection(form.picks)) return {}
  return {
    ...(form.category ? {} : { category: 'Pick a reason.' }),
    ...(form.category && !form.owner ? { owner: 'Pick an owner.' } : {}),
    ...(form.comment.trim() ? {} : { comment: 'Write why it is rejected.' }),
  }
}

/** Everything that stops the save, in the order of the screen. */
export function correctionProblems(form, was, today) {
  if (!hasNewValue(form, was)) return { nothing: 'Nothing is changed yet' }
  return {
    ...rejectionProblems(form),
    ...letterProblems(form, today),
    ...(form.reason.trim() ? {} : { reason: 'Write why it is corrected.' }),
  }
}

/** What the correction does to the village. @returns {{ text: string, tone?: 'good' | 'bad' }} */
export function correctionLine(form, was) {
  const [before, after] = [hasRejection(was.picks), hasRejection(form.picks)]
  if (before === after) return { text: 'Takes effect at once' }
  return after ? { text: 'Goes back to To do as rejected', tone: 'bad' } : { text: 'The village becomes approved', tone: 'good' }
}

export const correctionBody = (form, requestId) => ({
  techs: form.picks, letter_no: form.no.trim(), letter_date: letterDateIso(form.date), reason: form.reason.trim(), request_id: requestId,
  ...reasonBody(form.picks, form),
})
