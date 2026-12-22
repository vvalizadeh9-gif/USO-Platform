// Step 1 of signing in: the username (UEP-26). Continue never calls the
// server, so the page says the same thing for every username, real or not.
import Icon from '../../components/Icon'
import FieldMessage from './FieldMessage'

/**
 * @param {{
 *   username: string, onUsernameChange: (v: string) => void, error: string,
 *   rememberMe: boolean, onRememberChange: (v: boolean) => void,
 *   onContinue: (e: import('react').FormEvent) => void,
 *   inputRef: import('react').Ref<HTMLInputElement>,
 * }} props
 */
export default function UsernameStep({
  username, onUsernameChange, error, rememberMe, onRememberChange, onContinue, inputRef,
}) {
  return (
    <form onSubmit={onContinue} noValidate>
      <div className="uep-signin-field">
        <label htmlFor="login-username" className="uep-signin-label">Username</label>
        <div className="uep-signin-input-wrap">
          <Icon name="user" size={18} className="uep-signin-input-icon" />
          <input
            id="login-username"
            ref={inputRef}
            className="uep-signin-input"
            value={username}
            onChange={(e) => onUsernameChange(e.target.value)}
            placeholder="name.surname"
            // Always left to right: a Farsi keyboard must not flip a Latin
            // username around the caret.
            dir="ltr"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby="login-username-error"
          />
        </div>
        <FieldMessage id="login-username-error" message={error} />
      </div>
      <label className="uep-signin-check">
        <input type="checkbox" checked={rememberMe} onChange={(e) => onRememberChange(e.target.checked)} />
        Remember my username
      </label>
      <button type="submit" className="uep-signin-submit">
        Continue
        <Icon name="arrow--right" size={18} className="uep-signin-submit-icon" />
      </button>
    </form>
  )
}
