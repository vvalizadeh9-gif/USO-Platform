import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import AccountButton from '../../shell/AccountButton'
import GlobalSearch from '../../shell/GlobalSearch'
import { useRegisterHeader, useShell } from '../../shell/shellContext'
import BandWaves from '../band/BandWaves'
import Icon from '../Icon'
import NotificationCenter from '../NotificationCenter'
import { useFillPage } from '../pageMode'
import ExportMenu from './ExportMenu'
import Glyph from './Glyph'
import { TipProvider } from './tip'
import '../../styles/chrome.css'
import '../../styles/insights-kit.css'

/** How long the page may still be entering: figures that arrive in this time come
 * in with the page's entrance, later ones are just there. */
const ENTER_MS = 1900

/** 'is-entering' once. The class goes when nothing it started is moving. */
function useEntrance(still) {
  const pageRef = useRef(null)
  const [entering, setEntering] = useState(!still)
  useEffect(() => {
    if (still) return undefined
    let live = true
    const timer = setTimeout(async () => {
      const moving = (pageRef.current?.getAnimations?.({ subtree: true }) ?? []).filter((a) => a.effect?.getComputedTiming().endTime < ENTER_MS)
      await Promise.allSettled(moving.map((a) => a.finished))
      if (live) setEntering(false)
    }, ENTER_MS)
    return () => { live = false; clearTimeout(timer) }
  }, [still])
  return { pageRef, entering }
}

function ExportButton({ busy, disabled, onExport }) {
  const label = busy ? 'Preparing the export' : 'Export'
  return (
    <button type="button" className="ik-icon-button" aria-label={label} title={label} aria-busy={busy} disabled={disabled} onClick={busy ? undefined : onExport}>
      <Icon name="download" size={20} />
    </button>
  )
}

/**
 * The frame of an Insights page on the UEP design system (UEP-75): the yellow
 * band under a single row that holds the title, the page's switch and filters and
 * the search, and the stage below it, so the content starts high (UEP-91). The side bar beside it is the shell's (InsightsSideBar);
 * shell/framedPages.js lists the pages drawn in this frame.
 *
 * - `switcher`: beside the title, changes the whole page.
 * - `filters`: at the right of the title row.
 * - `onExport`: absent when the user may not export.
 * - `exports`: when there is more than one file, `[{ key, name, hint }]`; the
 *   button then says "Export" and opens a menu, and `onExport` gets the key.
 * - `exportOff`: the single export button is there, but not to be pressed yet.
 * - `back`: `{ to, label }`, a round arrow before the title.
 * - `className`: on the page, for the look of one app's pages.
 * - `aside`: a line of text at the right of the title row, in place of filters.
 * - `note`: a line under the title.
 * - `find`: `{ hint, value, onChange }`, the search of the page's own list. It is
 *   the top bar's search, so a page never has two (see GlobalSearch).
 * - `into`: the list that the search of a page of figures opens (see GlobalSearch).
 * - `here`: what the search finds on this page itself (see GlobalSearch).
 * - `headClass`, `head`: on the title row, and in place of it (Admin, UEP-84).
 * - `still`: no entrance, for a page that follows another one in the same frame.
 * - `stageClass`: on the stage, for the look of one app's content.
 */
export default function InsightsPage({ title, switcher, filters, onExport, exports, exporting = false, exportOff = false, aside, note, back, className = '', here, find, into, headClass = '', head, stageClass = '', still = false, children }) {
  useFillPage()
  useRegisterHeader()
  const { apps } = useShell()
  const { user, logout } = useAuth()
  const { pageRef, entering } = useEntrance(still)
  const signOut = useCallback(() => logout(), [logout])
  const exportButton = onExport && (exports
    ? <ExportMenu files={exports} busy={exporting} onPick={onExport} />
    : <ExportButton busy={exporting} disabled={exportOff} onExport={onExport} />)
  const titleRow = head ?? (
    <div className={`ik-head ${headClass}`.trim()} data-testid="page-header">
      {back && <Link to={back.to} className="ik-round" aria-label={back.label} title={back.label}><Glyph name="back" /></Link>}
      {note ? <div className="ik-titled"><h1><i>{title}</i></h1><p>{note}</p></div> : <h1><i>{title}</i></h1>}
      {switcher}
      {filters && <div className="ik-filters" role="group" aria-label="Filters">{filters}</div>}
      {aside && <p className="ik-aside">{aside}</p>}
    </div>
  )
  return (
    <TipProvider>
      <div ref={pageRef} className={`ik-page ${className} ${entering ? 'is-entering' : ''}`.replace(/\s+/g, ' ').trim()}>
        <div className="ik-band" aria-hidden="true"><div><BandWaves once /></div></div>
        <header className="ik-top uep-chrome" data-testid="insights-top-bar">
          {titleRow}
          <GlobalSearch apps={apps} compact brief here={here} find={find} into={into} />
          {exportButton}
          <NotificationCenter user={user} />
          <AccountButton className="ik-avatar" user={user} onSignOut={signOut} />
        </header>
        <div className={`ik-stage ${stageClass}`.trim()}>
          {children}
        </div>
      </div>
    </TipProvider>
  )
}
