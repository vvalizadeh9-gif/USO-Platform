import { saveOwner, saveUpdate } from './api'
import { commentBody, letterBody, ownerBody, recoverBody } from './formModel'

/** Send one village's form: only its comment, or what its act does. */
export function saveForm({ authority, row, form, comment, requestId }) {
  if (comment) return saveUpdate(commentBody({ authority, villageIds: [row.village_id], comment: form.comment, requestId }))
  if (form.act === 'owner') return saveOwner(row.case_id, ownerBody({ form, requestId }))
  if (form.act === 'recover') return saveUpdate(recoverBody({ authority, row, form, requestId }))
  return saveUpdate(letterBody({
    authority, letter: form, requestId, items: [{ row, picks: form.picks, why: { category: form.category, owner: form.owner } }],
  }))
}
