import { useCallback, useRef, useState } from 'react'
import Icon from '../components/Icon'
import NotificationCenter from '../components/NotificationCenter'
import { initialsOf } from '../lib/initials'
import { roleLabel } from '../lib/roles'
import AccountPopover from './AccountPopover'
import { useTheme } from './theme'

/** The rail's global block (UEP-47 §4): notifications, the app-wide theme
 * switch and the account row, the same on every page. */
export default function RailGlobal({ user, onSignOut }) {
  const [theme, toggleTheme] = useTheme()
  const [accountOpen, setAccountOpen] = useState(false)
  const accountRef = useRef(null)
  const closeAccount = useCallback(() => setAccountOpen(false), [])
  // Labelled by what a click will do.
  const themeLabel = theme === 'dark' ? 'Light theme' : 'Dark theme'
  return (
    <div className="uep-rail-global">
      <NotificationCenter user={user} variant="rail" />
      <button type="button" className="uep-rail-row" data-tip={themeLabel} onClick={toggleTheme}
        aria-label={`Switch to ${themeLabel.toLowerCase()}`}>
        <Icon name={theme === 'dark' ? 'light' : 'asleep'} size={16} />
        <span className="uep-rail-row-label">{themeLabel}</span>
      </button>
      <button
        ref={accountRef}
        type="button"
        className={`uep-rail-row uep-rail-me${accountOpen ? ' is-open' : ''}`}
        data-tip={user?.full_name || 'Account'}
        aria-label="Account menu"
        aria-expanded={accountOpen}
        onClick={() => setAccountOpen((o) => !o)}
      >
        <span className="uep-rail-avatar" aria-hidden="true">{initialsOf(user?.full_name)}</span>
        <span className="uep-rail-row-label uep-rail-who">
          <b>{user?.full_name}</b>
          <small>{roleLabel(user?.role?.name)}</small>
        </span>
      </button>
      {accountOpen && (
        <AccountPopover user={user} onClose={closeAccount} onSignOut={onSignOut} openerRef={accountRef} />
      )}
    </div>
  )
}
