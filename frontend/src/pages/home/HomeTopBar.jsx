import { useCallback, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import PauseMotion from '../../components/band/PauseMotion'
import Icon from '../../components/Icon'
import NotificationCenter from '../../components/NotificationCenter'
import UepMark from '../../components/UepMark'
import { initialsOf } from '../../lib/initials'
import AccountPopover from '../../shell/AccountPopover'
import GlobalSearch from '../../shell/GlobalSearch'
import { useExport } from './DrillPanel'
import '../../styles/chrome.css'

/** Export the To do summary as Excel. */
function ExportButton({ queues }) {
  const { busy, error, run } = useExport()
  const start = () => run('/me/home/export.xlsx', { panel: 'summary', title: 'To do', queues: queues.join(',') }, 'UEP_Summary.xlsx')
  return (
    <button
      type="button"
      className="uh-icon-btn"
      aria-label={busy ? 'Preparing the export' : 'Export to Excel'}
      title={error || 'Export to Excel'}
      aria-busy={busy}
      onClick={busy ? undefined : start}
    >
      <Icon name="download" size={20} />
      {error && <span className="sr-only" role="alert">{error}</span>}
    </button>
  )
}

function AccountButton({ user, onSignOut }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="uh-avatar"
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

/**
 * Home's top bar, on the yellow band (UEP-73): Home has no side bar and no
 * page header, so the app-wide controls live here. On a phone the slim header
 * already holds the logo, search, bell and account, so only the band's own
 * two buttons are left.
 *
 * `exportQueues` is the list of queue keys to export, or null when the user
 * may not export or nothing has loaded.
 */
export default function HomeTopBar({ user, apps, phone, exportQueues, paused, onTogglePause, onSignOut }) {
  return (
    <header className="uh-top uep-chrome" data-testid="home-top-bar">
      {!phone && (
        <>
          <Link to="/home" className="uh-brand" aria-label="UEP Home">
            <UepMark size={36} ink />
            <span>UEP</span>
          </Link>
          <GlobalSearch apps={apps} compact />
        </>
      )}
      <span className="uh-spacer" />
      <PauseMotion paused={paused} onToggle={onTogglePause} />
      {exportQueues && <ExportButton queues={exportQueues} />}
      {!phone && (
        <>
          <NotificationCenter user={user} />
          <AccountButton user={user} onSignOut={onSignOut} />
        </>
      )}
    </header>
  )
}
