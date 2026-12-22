// Changing your own password, in the sign-in frame (UEP-26).
//
// One screen serving two situations. Normally it is something a person chose
// to do, from the account menu. But after an administrator resets an account
// it is the *only* screen that account can use -- so it says why, and offers
// no way back to a platform that would only refuse.
//
// The current password is required in both cases, including the forced one.
// Somebody working off a temporary password was given it, so they can type it;
// requiring it is what stops an unattended browser being turned into a
// permanent account by whoever walks past next.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'
import Icon from '../components/Icon'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { detailMessage } from '../lib/apiError'
import AuthFrame from './auth/AuthFrame'
import PasswordChangeFields from './auth/PasswordChangeFields'
import SubmitButton from './auth/SubmitButton'
import { CHANGE_PASSWORD_MESSAGES } from './auth/signInModel'
import { usePasswordChange } from './auth/usePasswordChange'

export default function ChangePassword() {
  const { user, refreshUser } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const forced = Boolean(user?.must_change_password)

  const form = usePasswordChange({ forced })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    form.focus('current')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (busy || !form.check()) return
    setBusy(true)
    try {
      // Changing a password ends every session the account has, this one
      // included, so the server sets a fresh session cookie in its answer
      // rather than signing someone out for succeeding.
      await api.post('/auth/me/password', {
        current_password: form.values.current, new_password: form.values.next,
      })
      await refreshUser()
      toast.success('Password changed', 'Any other device signed in to this account has been signed out.')
      navigate('/', { replace: true })
    } catch (err) {
      form.refuse(null, detailMessage(err, CHANGE_PASSWORD_MESSAGES.failed))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame>
      <div className="uep-signin-step">
        {!forced && (
          <button type="button" className="uep-signin-back" onClick={() => navigate('/')}>
            <Icon name="arrow--left" size={16} />
            Back
          </button>
        )}
        <h1 className="uep-signin-heading">Choose a new password</h1>
        {forced && <p className="uep-signin-lead">Your password was reset by an administrator.</p>}
        <form onSubmit={submit} noValidate aria-busy={busy}>
          <PasswordChangeFields form={form} />
          <SubmitButton label="Save and continue" busyLabel="Saving…" busy={busy} />
        </form>
      </div>
    </AuthFrame>
  )
}
