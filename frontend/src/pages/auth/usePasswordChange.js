// The state of a change-password form (UEP-72): the values, the one problem
// shown, and focus. Used by Change password and by the view inside the
// sign-in card, so the two cannot drift apart. Sending is the caller's.
import { useRef, useState } from 'react'
import { passwordProblem } from './signInModel'

const EMPTY = Object.freeze({ current: '', next: '', confirm: '' })

/**
 * @param {{ forced?: boolean, username?: string }} options
 *   forced: an administrator reset the password.
 *   username: the name to start from; leave out where the account is known.
 */
export function usePasswordChange({ forced = false, username } = {}) {
  const [values, setValues] = useState(() => (username === undefined ? EMPTY : { ...EMPTY, username }))
  // `field` is null for a problem that belongs to no single field.
  const [problem, setProblem] = useState(/** @type {{ field: string|null, message: string }|null} */ (null))
  const inputs = useRef({})

  const focus = (field) => inputs.current[field]?.focus()

  function set(field, value) {
    setValues((v) => ({ ...v, [field]: value }))
    setProblem(null)
  }

  /** Show a problem and put the caret where it can be fixed. */
  function refuse(field, message, focusField = field) {
    setProblem({ field, message })
    focus(focusField)
  }

  /** True when the form may be sent; otherwise the first problem is shown. */
  function check() {
    const found = passwordProblem({ ...values, forced })
    if (!found) return true
    refuse(found.field, found.message)
    return false
  }

  return {
    values,
    forced,
    set,
    refuse,
    check,
    focus,
    clearProblem: () => setProblem(null),
    errorFor: (field) => (problem && problem.field === field ? problem.message : ''),
    register: (field) => (el) => { inputs.current[field] = el },
  }
}
