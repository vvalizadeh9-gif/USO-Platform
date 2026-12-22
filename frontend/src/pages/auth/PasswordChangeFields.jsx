// The fields and live rules of a change-password form, shared by Change
// password and the view inside the sign-in card (UEP-26, UEP-72).
import { useState } from 'react'
import Icon from '../../components/Icon'
import FieldMessage from './FieldMessage'
import { MIN_PASSWORD_LENGTH } from './signInModel'

function Rule({ met, children }) {
  return (
    <li className={met ? 'is-met' : undefined}>
      <span className="uep-signin-rule-dot" aria-hidden="true">
        <Icon name="checkmark" size={16} />
      </span>
      {children}
      <span className="sr-only">{met ? ' (done)' : ' (not yet)'}</span>
    </li>
  )
}

function Rules({ next, confirm }) {
  return (
    <ul className="uep-signin-rules" aria-label="Password rules">
      <Rule met={next.length >= MIN_PASSWORD_LENGTH}>At least {MIN_PASSWORD_LENGTH} characters</Rule>
      <Rule met={next.length > 0 && next === confirm}>Both new passwords match</Rule>
    </ul>
  )
}

function Field({ form, field, id, label, icon = 'password', reveal = null, disabled, ...input }) {
  const error = form.errorFor(field)
  return (
    <div className="uep-signin-field">
      <label htmlFor={id} className="uep-signin-label">{label}</label>
      <div className="uep-signin-input-wrap">
        <Icon name={icon} size={18} className="uep-signin-input-icon" />
        <input
          id={id}
          ref={form.register(field)}
          className={`uep-signin-input${reveal ? ' uep-signin-input-reveal' : ''}`}
          value={form.values[field]}
          onChange={(e) => form.set(field, e.target.value)}
          // Always left to right: a Farsi keyboard must not flip Latin text.
          dir="ltr"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-error`}
          {...input}
        />
        {reveal}
      </div>
      <FieldMessage id={`${id}-error`} message={error} />
    </div>
  )
}

/**
 * @param {{ form: ReturnType<typeof import('./usePasswordChange').usePasswordChange>, disabled?: boolean }} props
 *   disabled: locked out, so nothing can be typed until the countdown ends.
 */
export default function PasswordChangeFields({ form, disabled = false }) {
  const [show, setShow] = useState(false)
  const { username, next, confirm } = form.values
  const newType = show ? 'text' : 'password'

  const revealButton = (
    <button
      type="button"
      className="uep-signin-reveal"
      onClick={() => setShow((v) => !v)}
      aria-label={show ? 'Hide password' : 'Show password'}
      aria-controls="new-password confirm-password"
    >
      <Icon name={show ? 'view--off' : 'view'} size={18} />
    </button>
  )

  return (
    <>
      <div className="uep-signin-grid">
        {username !== undefined && (
          <Field form={form} field="username" id="change-username" label="Username" icon="user" disabled={disabled}
            placeholder="name.surname" autoComplete="username" autoCapitalize="none" spellCheck={false} />
        )}
        <Field form={form} field="current" id="current-password" type="password" disabled={disabled}
          label={form.forced ? 'Password you were given' : 'Current password'} autoComplete="current-password" />
        <Field form={form} field="next" id="new-password" label="New password" type={newType} disabled={disabled}
          autoComplete="new-password" reveal={revealButton} />
        <Field form={form} field="confirm" id="confirm-password" label="Repeat new password" type={newType}
          disabled={disabled} autoComplete="new-password" />
      </div>
      <Rules next={next} confirm={confirm} />
      <FieldMessage id="change-password-error" message={form.errorFor(null)} />
    </>
  )
}
