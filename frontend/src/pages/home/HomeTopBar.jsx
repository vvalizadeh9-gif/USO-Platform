import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import PauseMotion from '../../components/band/PauseMotion'
import NotificationCenter from '../../components/NotificationCenter'
import AccountButton from '../../shell/AccountButton'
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

/**
 * Home's top bar (UEP-73, UEP-127): the MTN logo, UEP, how fresh the page is, and the controls: Home has no side bar and no
 * page header, so the app-wide controls live here.
 *
 * `exportQueues` is the list of queue keys to export, or null when the user
 * may not export or nothing has loaded.
 */
export default function HomeTopBar({ user, apps, exportQueues, onSignOut, paused, onPause, children }) {
  return (
    <header className="uh-top uep-chrome" data-testid="home-top-bar">
      <Link to="/home" className="uh-brand" aria-label="UEP Home"><h1>UEP</h1></Link>
      {children}
      <span className="uh-spacer" />
      <PauseMotion paused={paused} onToggle={onPause} />
      <GlobalSearch apps={apps} compact brief />
      {exportQueues && <ExportButton queues={exportQueues} />}
      <NotificationCenter user={user} />
      <AccountButton className="uh-avatar" user={user} onSignOut={onSignOut} />
    </header>
  )
}
