// The foot of the card on both sign-in steps (UEP-72): who to ask, and
// Change password.

/** @param {{ onNeedAccess: () => void, onChangePassword: () => void }} props */
export default function CardFooter({ onNeedAccess, onChangePassword }) {
  return (
    <div className="uep-signin-links">
      <span>
        Need access?{' '}
        <button type="button" className="uep-signin-link" onClick={onNeedAccess}>
          Ask your UEP administrator
        </button>
      </span>
      <button type="button" className="uep-signin-link" onClick={onChangePassword}>
        Change password
      </button>
    </div>
  )
}
