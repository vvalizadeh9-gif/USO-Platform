// The one main button of a card that calls the server (UEP-72): its label,
// the yellow line while busy, green when done, and grey with the countdown
// while locked out. It stays focusable throughout (aria-disabled).
import Icon from '../../components/Icon'
import { formatCountdown } from '../../lib/signInErrors'

const NOT_LOCKED = Object.freeze({ locked: false, remaining: 0 })

/**
 * @param {{
 *   label: string, busyLabel: string, busy: boolean,
 *   done?: boolean, doneLabel?: string,
 *   lockout?: { locked: boolean, remaining: number },
 * }} props
 */
export default function SubmitButton({ label, busyLabel, busy, done = false, doneLabel = '', lockout = NOT_LOCKED }) {
  const { locked, remaining } = lockout
  let text = label
  if (done) text = doneLabel
  else if (locked) text = `Try again in ${formatCountdown(remaining)}`
  else if (busy) text = busyLabel

  const icon = done ? 'checkmark' : locked ? 'locked' : 'arrow--right'
  const state = done ? ' is-done' : locked ? ' is-locked' : ''
  return (
    <button
      type="submit"
      className={`uep-signin-submit${state}`}
      aria-disabled={busy || locked || done || undefined}
      aria-busy={busy || undefined}
    >
      {text}
      {!busy && <Icon name={icon} size={20} className="uep-signin-submit-icon" />}
    </button>
  )
}
