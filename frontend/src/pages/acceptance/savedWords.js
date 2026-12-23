import { ownerOn } from './reasonModel'
import { CONTRACTOR, MTN } from './villageModel'
import { nameOf } from './words'

/** What a letter did to one village, in the words of whoever filed it. */
function letterWords(name, { outcome, form }, row, { book, viewer }) {
  if (viewer === CONTRACTOR) return `${name} is sent to MTN for the check`
  if (outcome === 'rejected') return `${name} goes to ${ownerOn(book, form.owner, row)}`
  return outcome === 'approved' ? `${name} is approved` : `${name} is updated`
}

/**
 * The message after a save on one village.
 * @param {object} row @param {{ act: string, outcome: string, comment: boolean, form: object }} done
 * @param {{ book: object, viewer: string }} page
 */
export function savedWords(row, done, page) {
  const name = nameOf(row)
  if (done.comment) return `Comment saved for ${name}`
  if (done.act === 'owner') return `${name} is now with ${ownerOn(page.book, done.form.owner, row)}`
  if (done.act === 'letter') return letterWords(name, done, row, page)
  return page.viewer === MTN ? `${name} is recovered, back to ${row.contractor || 'the contractor'}` : `${name} is sent to MTN for approval`
}
