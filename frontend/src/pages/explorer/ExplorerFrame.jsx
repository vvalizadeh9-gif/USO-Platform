import { useState } from 'react'
import { Link, Outlet, useMatch, useSearchParams } from 'react-router-dom'
import BandWaves from '../../components/band/BandWaves'
import DetailsDrawer from '../../components/insights-kit/DetailsDrawer'
import Glyph from '../../components/insights-kit/Glyph'
import { useFileExport } from '../../components/insights-kit/useFileExport'
import NotificationCenter from '../../components/NotificationCenter'
import { useFillPage } from '../../components/pageMode'
import UepMark from '../../components/UepMark'
import RecentActions from '../../components/work/RecentActions'
import { WorkProvider } from '../../components/work/WorkContext'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import AccountButton from '../../shell/AccountButton'
import { useRegisterHeader, useShell } from '../../shell/shellContext'
import ExplorerSearch from './ExplorerSearch'
import { apiParams, readListState } from './listModel'
import '../../styles/chrome.css'
import '../../styles/insights-kit.css'
import '../../styles/work.css'
import '../../styles/explorer-pages.css'

const SITE_ROUTE = '/explorer/sites/:workItemId'

/** The open site's file, or the list as it is filtered. */
function ExportButton() {
  const [params] = useSearchParams()
  const site = useMatch(SITE_ROUTE)
  const { busy, save } = useFileExport()
  const start = () => (site
    ? save('/explorer/sites/export', { ids: [site.params.workItemId] }, 'explorer_site.xlsx')
    : save('/explorer/sites/export', apiParams(readListState(params)), 'explorer_sites.xlsx'))
  return (
    <button type="button" className="ik-icon-button" aria-busy={busy} aria-label={busy ? 'Preparing the export' : 'Export'} title="Export" onClick={busy ? undefined : start}>
      <Glyph name="download" />
    </button>
  )
}

/** Your own last actions, each with Undo for 2 minutes (?view=history). */
function RecentPanel({ onClose }) {
  return (
    <DetailsDrawer bySide path={[{ key: 'recent', name: 'Your recent actions' }]} onClose={onClose} className="xp-panel is-recent"
      summary="Each one can be undone for 2 minutes.">
      <RecentActions extra={{ tools: <></>, description: <></> }} />
    </DetailsDrawer>
  )
}

function TopBar({ placeRef, onHistory }) {
  const { phone } = useShell()
  const { user, logout } = useAuth()
  return (
    <header className="ik-top uep-chrome xp-top" data-testid="explorer-top-bar">
      {!phone && (
        <Link to="/home" className="ik-brand" aria-label="UEP Home">
          <UepMark size={36} ink />
        </Link>
      )}
      {!phone && <div ref={placeRef} className="xp-title" />}
      <ExplorerSearch />
      <button type="button" className="ik-icon-button" aria-label="Your recent actions" title="Your recent actions" onClick={onHistory}><Glyph name="undo" /></button>
      {can(user, FEATURE.EXPORTS) && <ExportButton />}
      {!phone && (
        <>
          <NotificationCenter user={user} />
          <AccountButton className="ik-avatar" user={user} onSignOut={() => logout()} />
        </>
      )}
    </header>
  )
}

/**
 * The frame of Explorer's two pages (UEP-81, UEP-91): the yellow band under one
 * row with the page's title and filters (TitleRow) and Explorer's own search.
 * No side bar. It stays while the person goes from the list to a site and
 * back, so the search keeps the keyboard.
 */
export default function ExplorerFrame() {
  useFillPage()
  useRegisterHeader()
  const [place, setPlace] = useState(null)
  const [params, setParams] = useSearchParams()
  const show = (view) => {
    const next = new URLSearchParams(params)
    if (view) next.set('view', view)
    else next.delete('view')
    setParams(next, { replace: true })
  }
  return (
    <WorkProvider>
      <div className="ik-page xp-page is-full">
        <div className="ik-band" aria-hidden="true"><div><BandWaves once /></div></div>
        <TopBar placeRef={setPlace} onHistory={() => show('history')} />
        <div className="ik-stage"><Outlet context={place} /></div>
      </div>
      {params.get('view') === 'history' && <RecentPanel onClose={() => show(null)} />}
    </WorkProvider>
  )
}
