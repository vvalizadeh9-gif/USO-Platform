// The UEP sign-in page (UEP-26). Layout and motion: src/styles/signin.css.
//
// One centred card on a yellow band. Username first (Continue, which never
// calls the server), then the password. "Forgot password?" and "Need access?"
// open a help panel inside the card with the contact set by Admin. "Change
// password" opens in the card too, at ?view=change (UEP-72).
// A lockout (429) shows a countdown from Retry-After instead of an error.
// Every sign-in lands on the landing page.
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { reducedMotion } from '../lib/motionPreference'
import { forgetUsername, readRememberedUsername, rememberUsername } from '../lib/rememberedUsername'
import { sessionExpiredFrom } from '../lib/returnTo'
import { hasHome } from '../lib/roles'
import { startPathFor } from '../phone/start'
import { primeHome } from '../shell/HomeData'
import { SIGN_IN_MESSAGES, mapSignInError, validatePassword, validateUsername } from '../lib/signInErrors'
import AuthFrame, { SignedInCurtain } from './auth/AuthFrame'
import CardFooter from './auth/CardFooter'
import ChangePasswordStep from './auth/ChangePasswordStep'
import HelpPanel from './auth/HelpPanel'
import PasswordStep from './auth/PasswordStep'
import SignInNotice from './auth/SignInNotice'
import UsernameStep from './auth/UsernameStep'
import { useLockout } from './auth/useLockout'
import { useSignInSettings } from './auth/useSignInSettings'

/** How long the "Opening Home" curtain shows before navigating. Short on
 * purpose: nobody waits for an animation (UEP-130). */
const ARRIVAL_MS = 350

const STEP = Object.freeze({ USERNAME: 'username', PASSWORD: 'password', HELP: 'help', CHANGE: 'change' })

/** `?view=change`: Change password, kept in the URL so it survives a reload. */
const VIEW_PARAM = 'view'

function initialStep(remembered, params) {
  if (params.get('help') === '1') return STEP.HELP
  return remembered ? STEP.PASSWORD : STEP.USERNAME
}

/**
 * @param {{ onArriving?: (arriving: boolean) => void }} props
 *   onArriving: told when a sign-in succeeded and the curtain is showing, so
 *   the route can hold off its own redirect until the page navigates.
 */
export default function Login({ onArriving = () => {} }) {
  const { login, user } = useAuth()
  // Read by the arrival timer, which was set before the person was known.
  const signedIn = useRef(user)
  signedIn.current = user
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const settings = useSignInSettings()
  const sessionExpired = sessionExpiredFrom(params.toString())

  // Read once: the box starts ticked exactly when a name was remembered.
  const [remembered] = useState(readRememberedUsername)
  // While Change password is open this keeps the step it was opened from.
  const [signInStep, setSignInStep] = useState(() => initialStep(remembered, params))
  const step = params.get(VIEW_PARAM) === STEP.CHANGE ? STEP.CHANGE : signInStep
  // Where the help panel's Back returns to.
  const [helpFrom, setHelpFrom] = useState(remembered ? STEP.PASSWORD : STEP.USERNAME)
  // 'first' on load (the card rises as a whole), then the slide direction.
  const [entry, setEntry] = useState('first')
  const [username, setUsername] = useState(remembered)
  const [rememberMe, setRememberMe] = useState(Boolean(remembered))
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [usernameError, setUsernameError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [busy, setBusy] = useState(false)
  const [arrived, setArrived] = useState(false)
  const [passwordChanged, setPasswordChanged] = useState(false)
  const lockout = useLockout()

  const usernameRef = useRef(null)
  const passwordRef = useRef(null)
  const helpBackRef = useRef(null)
  // Set when going back to step 1, so the name is selected for retyping.
  const selectUsername = useRef(false)
  // The pending "go to the landing page" after a sign-in. Cancelled if the
  // page goes away first, so a stale navigation never fires later.
  const arrivalTimer = useRef(null)
  useEffect(() => () => clearTimeout(arrivalTimer.current), [])

  // Focus follows the step. On load too: the first thing to type is focused.
  // Change password places its own.
  useEffect(() => {
    if (step === STEP.USERNAME) {
      usernameRef.current?.focus()
      if (selectUsername.current) usernameRef.current?.select()
      selectUsername.current = false
    } else if (step === STEP.PASSWORD) {
      passwordRef.current?.focus()
    } else if (step === STEP.HELP) {
      helpBackRef.current?.focus()
    }
  }, [step])

  // When a lockout ends, the field is usable again: put the caret back in it.
  useEffect(() => {
    if (!lockout.locked && step === STEP.PASSWORD && !busy) passwordRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockout.locked])

  function go(next, direction) {
    setEntry(direction)
    setSignInStep(next)
  }

  function showChangePassword(open) {
    setEntry(open ? 'fwd' : 'bwd')
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (open) next.set(VIEW_PARAM, STEP.CHANGE)
      else next.delete(VIEW_PARAM)
      return next
    }, { replace: !open })
  }

  /** No session was started: back to step 1, to sign in with the new password. */
  function onPasswordChanged(name) {
    setUsername(name)
    setPassword('')
    setPasswordError('')
    setUsernameError('')
    setPasswordChanged(true)
    setSignInStep(STEP.USERNAME)
    showChangePassword(false)
  }

  function openHelp() {
    setHelpFrom(step === STEP.HELP ? helpFrom : step)
    go(STEP.HELP, 'fwd')
  }

  function onContinue(e) {
    e.preventDefault()
    const problem = validateUsername(username)
    if (problem) {
      setUsernameError(problem)
      usernameRef.current?.focus()
      return
    }
    setUsername(username.trim())
    setPasswordChanged(false)
    go(STEP.PASSWORD, 'fwd')
  }

  function onNotYou() {
    setPassword('')
    setPasswordError('')
    selectUsername.current = true
    go(STEP.USERNAME, 'bwd')
  }

  function handleCapsLock(e) {
    if (typeof e.getModifierState === 'function') setCapsLockOn(e.getModifierState('CapsLock'))
  }

  function refusePassword(message) {
    setPasswordError(message)
    passwordRef.current?.focus()
  }

  function arrive() {
    setArrived(true)
    const delay = reducedMotion() ? 0 : ARRIVAL_MS
    // Every sign-in lands on the landing page ("/" resolves to the role's home).
    arrivalTimer.current = setTimeout(() => navigate(startPathFor(signedIn.current), { replace: true }), delay)
  }

  async function onSignIn(e) {
    e.preventDefault()
    if (busy || arrived || lockout.locked) return
    const problem = validatePassword(password)
    if (problem) {
      refusePassword(problem)
      return
    }
    setBusy(true)
    // Told before the request, so the route never redirects on the user
    // appearing before the curtain has had its moment.
    onArriving(true)
    try {
      const who = await login(username, password)
      // Home's numbers are asked for now, so they are there when it opens.
      if (who && !who.must_change_password && hasHome(who.role?.name)) primeHome(who.id)
      if (rememberMe) rememberUsername(username)
      else forgetUsername()
      setBusy(false)
      arrive()
    } catch (err) {
      onArriving(false)
      setBusy(false)
      setPassword('')
      const refusal = mapSignInError(err)
      if (refusal.kind === 'lockout') {
        setPasswordError('')
        lockout.start(refusal.retryAfter)
        return
      }
      refusePassword(refusal.message)
    }
  }

  // Once the password is changed, "your session expired" is old news.
  const outcome = passwordChanged
    ? SIGN_IN_MESSAGES.passwordChanged
    : sessionExpired && SIGN_IN_MESSAGES.sessionExpired

  return (
    <AuthFrame overlay={arrived && !reducedMotion() ? <SignedInCurtain /> : null}>
      <div key={step} className={`uep-signin-step is-${entry}`}>
        {step === STEP.HELP ? (
          <HelpPanel ref={helpBackRef} support={settings.support} onBack={() => go(helpFrom, 'bwd')} />
        ) : step === STEP.CHANGE ? (
          <ChangePasswordStep
            username={username.trim()}
            lockout={lockout}
            onBack={() => showChangePassword(false)}
            onChanged={onPasswordChanged}
          />
        ) : (
          <>
            <h1 className="uep-signin-heading">Sign in</h1>
            {settings.notice && <SignInNotice>{settings.notice.text}</SignInNotice>}
            {outcome && <SignInNotice>{outcome}</SignInNotice>}
            {step === STEP.USERNAME ? (
              <UsernameStep
                username={username}
                onUsernameChange={(v) => {
                  setUsername(v)
                  setUsernameError('')
                }}
                error={usernameError}
                rememberMe={rememberMe}
                onRememberChange={setRememberMe}
                onContinue={onContinue}
                inputRef={usernameRef}
              />
            ) : (
              <PasswordStep
                username={username}
                onNotYou={onNotYou}
                password={password}
                onPasswordChange={(v) => {
                  setPassword(v)
                  setPasswordError('')
                }}
                showPassword={showPassword}
                onToggleShow={() => setShowPassword((v) => !v)}
                capsLockOn={capsLockOn}
                onCapsKey={handleCapsLock}
                error={passwordError}
                lockout={lockout}
                busy={busy}
                arrived={arrived}
                onSubmit={onSignIn}
                onForgot={openHelp}
                inputRef={passwordRef}
              />
            )}
            <CardFooter onNeedAccess={openHelp} onChangePassword={() => showChangePassword(true)} />
          </>
        )}
      </div>
    </AuthFrame>
  )
}
