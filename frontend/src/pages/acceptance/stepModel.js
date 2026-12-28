// The three steps of a village's letter: which one the person stands on, and
// what is still missing, in the words of the next thing to do. Plain functions.
import { fileIds } from '../../lib/letterFiles'
import { letterNumberError } from '../../lib/letterRules'
import { openTechs, outcomeOf } from './villageModel'
import { isCommentOptional } from './formModel'

export const RESULT = 0
export const LETTER = 1
export const EXTRAS = 2
const ALL_DONE = 3

/** What is missing in the order of the screen. `field` is the control that takes it, `filled` how much of the form is there. */
function missing({ form, row, problems }) {
  const unset = openTechs(row).find((tech) => !form.picks[tech])
  const isEmpty = outcomeOf(form.picks, openTechs(row)) === 'none'
  if (isEmpty || (unset && !form.no.trim())) return { step: RESULT, filled: 0, text: `Choose the ${unset} result`, field: `pick-${unset}` }
  if (problems.category) return { step: RESULT, filled: .2, text: 'Say why it is rejected', field: 'reason' }
  if (problems.owner) return { step: RESULT, filled: .3, text: 'Pick an owner', field: 'owner' }
  if (!form.no.trim() || letterNumberError(form.no)) return { step: LETTER, filled: .4, text: 'Type the letter number', field: 'no' }
  if (problems.date) return { step: LETTER, filled: .7, text: 'Give the letter date', field: 'date' }
  if (problems.comment) return { step: EXTRAS, filled: .85, text: 'Write why it is rejected', field: 'comment' }
  return null
}

/** @returns {{ at: number, next: { text: string, field: string } | null, done: boolean[] }} */
export function letterSteps(edit, row) {
  const next = missing({ form: edit.form, row, problems: edit.problems })
  const at = next?.step ?? ALL_DONE
  const hasExtras = Boolean(edit.form.comment.trim() || fileIds(edit.form).length)
  return { at, next, done: [at > RESULT, at > LETTER, at === ALL_DONE && hasExtras], isOptional: isCommentOptional(edit.form, row) }
}

/** How far the running uploads are together, or null when none runs. */
export function uploadShare(form) {
  const running = [...form.scans, ...form.attachments].filter((file) => file.status === 'uploading')
  if (!running.length) return null
  return Math.round(running.reduce((sum, file) => sum + (file.percent ?? 0), 0) / running.length)
}
