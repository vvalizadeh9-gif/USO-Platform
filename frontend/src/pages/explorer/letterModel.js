import { formatGregorian } from '../../lib/dates'
import { plural } from './explorerModel'

const RESULT = { approved: 'Approved', rejected: 'Rejected', mixed: 'Approved and rejected' }

export const letterTitle = (letter) => `${letter.authority} letter ${letter.number}`
export const letterFacts = (letter) => [RESULT[letter.result], formatGregorian(letter.date)].filter(Boolean).join(', ')

/** What stands behind a letter button. */
export function filesText({ files }) {
  if (!files.length) return 'No scan'
  return files.length === 1 ? 'Letter' : `Letter and ${plural(files.length - 1, 'more file')}`
}

/** "Letter" and "Attachment", numbered where there are several of one. */
export function fileTabs(files) {
  return files.map((file) => {
    const same = files.filter((f) => f.attachment === file.attachment)
    const name = file.attachment ? 'Attachment' : 'Letter'
    return same.length > 1 ? `${name} ${same.indexOf(file) + 1}` : name
  })
}
