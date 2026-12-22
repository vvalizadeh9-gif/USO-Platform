// Change password inside the sign-in card, before signing in (UEP-72). The
// server starts no session: on success the person goes back to step 1 and
// signs in with the new password.
import { useEffect, useState } from 'react'
import api from '../../api/client'
import Icon from '../../components/Icon'
import { mapChangePasswordError } from '../../lib/signInErrors'
import LockoutBox from './LockoutBox'
import PasswordChangeFields from './PasswordChangeFields'
import SubmitButton from './SubmitButton'
import { usePasswordChange } from './usePasswordChange'

/**
 * @param {{
 *   username: string, onBack: () => void, onChanged: (username: string) => void,
 *   lockout: ReturnType<typeof import('./useLockout').useLockout>,
 * }} props
 *   lockout: the sign-in's own; the server counts both on the same counters.
 */
export default function ChangePasswordStep({ username, onBack, onChanged, lockout }) {
  const form = usePasswordChange({ username })
  const [busy, setBusy] = useState(false)
  const { locked, remaining, total } = lockout

  // On opening, and when a lockout ends: the first field still to fill.
  useEffect(() => {
    if (!locked) form.focus(form.values.username ? 'current' : 'username')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked])

  function showRefusal(err) {
    const refusal = mapChangePasswordError(err)
    if (refusal.kind === 'lockout') {
      form.clearProblem()
      lockout.start(refusal.retryAfter)
    } else if (refusal.kind === 'newPassword') {
      form.refuse('next', refusal.message)
    } else {
      // Cleared as at sign-in, ready to be typed again.
      if (refusal.countsAsFailure) form.set('current', '')
      form.refuse(null, refusal.message, 'current')
    }
  }

  async function submit(e) {
    e.preventDefault()
    if (busy || locked || !form.check()) return
    const name = form.values.username.trim()
    setBusy(true)
    try {
      await api.post('/auth/change-password', {
        username: name, current_password: form.values.current, new_password: form.values.next,
      })
      onChanged(name)
    } catch (err) {
      setBusy(false)
      showRefusal(err)
    }
  }

  return (
    <>
      <button type="button" className="uep-signin-back" onClick={onBack} disabled={busy}>
        <Icon name="arrow--left" size={16} />
        Back
      </button>
      <h1 className="uep-signin-heading">Change password</h1>
      <p className="uep-signin-lead">You will sign in again with the new one.</p>
      <form onSubmit={submit} noValidate aria-busy={busy}>
        {locked && <LockoutBox remaining={remaining} total={total} />}
        <PasswordChangeFields form={form} disabled={locked} />
        <SubmitButton label="Change password" busyLabel="Changing…" busy={busy} lockout={lockout} />
      </form>
    </>
  )
}
