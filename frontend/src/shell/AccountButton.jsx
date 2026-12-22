import { useCallback, useRef, useState } from 'react'
import { initialsOf } from '../lib/initials'
import AccountPopover from './AccountPopover'

/** The account button of a page's own top bar (Home, Insights pages): the
 * user's initials, and the account menu it opens. */
export default function AccountButton({ user, onSignOut, className }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={className}
        aria-label="Account menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {initialsOf(user?.full_name)}
      </button>
      {open && <AccountPopover user={user} onClose={close} onSignOut={onSignOut} openerRef={buttonRef} />}
    </>
  )
}
