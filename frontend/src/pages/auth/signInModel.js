// Small pure helpers the sign-in and change-password screens share (UEP-26).
import { validateUsername } from '../../lib/signInErrors'

export const MIN_PASSWORD_LENGTH = 12

export const CHANGE_PASSWORD_MESSAGES = Object.freeze({
  noCurrent: 'Enter your current password.',
  noCurrentForced: 'Enter the password you were given.',
  sameAsCurrent: 'Choose a password that is different from the current one.',
  mismatch: 'The two passwords do not match.',
  failed: 'Could not change the password. Please try again.',
})

/** "name.surname" -> "NS"; "sara" -> "S". */
export function usernameInitials(username) {
  const parts = String(username).split(/[.\s_-]+/).filter(Boolean)
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase()
}

/**
 * The help panel's contact rows that have a value, in display order.
 * @param {{ name?: string|null, hours?: string|null, email?: string|null, phone?: string|null }} support
 * @returns {{ icon: 'user'|'email'|'phone', title: string, detail: string }[]}
 */
export function contactRows(support) {
  const rows = [
    { icon: 'user', title: support?.name, detail: support?.hours || '' },
    { icon: 'email', title: support?.email, detail: 'Include your username' },
    { icon: 'phone', title: support?.phone, detail: 'Internal phone' },
  ]
  return rows.filter((row) => row.title && String(row.title).trim())
}

/**
 * Change password: the first problem, with the field it belongs to, or null.
 * What is missing first, then the new password itself, then the match.
 * @param {{ username?: string, current: string, next: string, confirm: string, forced: boolean }} fields
 *   username: only where the person types it; left out when they are signed in.
 * @returns {{ field: 'username'|'current'|'next'|'confirm', message: string } | null}
 */
export function passwordProblem({ username, current, next, confirm, forced }) {
  const noUsername = username === undefined ? null : validateUsername(username)
  if (noUsername) return { field: 'username', message: noUsername }
  if (!current) {
    return {
      field: 'current',
      message: forced ? CHANGE_PASSWORD_MESSAGES.noCurrentForced : CHANGE_PASSWORD_MESSAGES.noCurrent,
    }
  }
  if (next.length < MIN_PASSWORD_LENGTH) {
    const count = `${next.length} character${next.length === 1 ? '' : 's'}`
    return { field: 'next', message: `That is ${count}; ${MIN_PASSWORD_LENGTH} is the minimum.` }
  }
  if (next === current) return { field: 'next', message: CHANGE_PASSWORD_MESSAGES.sameAsCurrent }
  if (next !== confirm) return { field: 'confirm', message: CHANGE_PASSWORD_MESSAGES.mismatch }
  return null
}
