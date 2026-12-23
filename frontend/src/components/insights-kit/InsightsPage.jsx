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

/** How long the entrance, and the charts growing again, keep their class. */
const ENTER_MS = 1900
const REGROW_MS = 1800

/** 'is-entering' once, then 'is-regrowing' whenever `view` changes, so a new
 * filter is seen in the charts. */
function useStageMotion(view) {
  const [motion, setMotion] = useState('is-entering')
  const first = useRef(true)
  useEffect(() => {
    const entering = first.current
    first.current = false
    setMotion(entering ? 'is-entering' : 'is-regrowing')
    const timer = setTimeout(() => setMotion(''), entering ? ENTER_MS : REGROW_MS)
    return () => clearTimeout(timer)
  }, [view])
  return motion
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
 * band with its top bar, the title row with the page's switch and filters, and
 * the stage below. The side bar beside it is the shell's (InsightsSideBar);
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
 * - `oneRow`: title and filters stand in the top bar, so the content starts
 *   right under it; the search field widens over them while it is used.
 * - `here`: what the search finds on this page itself (see GlobalSearch).
 * - `search`, `band`, `tools`, `head`: Admin's own top-bar search, moving band,
 *   extra top-bar buttons and title row, in place of the usual ones (UEP-84).
 * - `stageClass`: on the stage, for the look of one app's content.
 * - `view`: a string of everything that is filtered; the charts grow again
 *   when it changes.
 */
export default function InsightsPage({ title, switcher, filters, onExport, exports, exporting = false, exportOff = false, aside, note, back, oneRow = false, className = '', here, search, band, tools, head, stageClass = '', view = '', children }) {
  useFillPage()
  useRegisterHeader()
  const { apps, phone } = useShell()
  const { user, logout } = useAuth()
  const motion = useStageMotion(view)
  const signOut = useCallback(() => logout(), [logout])
  const exportButton = onExport && (exports
    ? <ExportMenu files={exports} busy={exporting} onPick={onExport} />
    : <ExportButton busy={exporting} disabled={exportOff} onExport={onExport} />)
  const inBar = oneRow && !phone
  const titleRow = head ?? (
    <div className="ik-head" data-testid="page-header">
      {back && <Link to={back.to} className="ik-round" aria-label={back.label} title={back.label}><Glyph name="back" /></Link>}
      {note ? <div className="ik-titled"><h1><i>{title}</i></h1><p>{note}</p></div> : <h1><i>{title}</i></h1>}
      {phone && exportButton}
      {switcher}
      {filters && <div className="ik-filters" role="group" aria-label="Filters">{filters}</div>}
      {aside && <p className="ik-aside">{aside}</p>}
    </div>
  )
  return (
    <TipProvider>
      <div className={`ik-page ${inBar ? 'is-one-row' : ''} ${className} ${motion}`.replace(/\s+/g, ' ').trim()}>
        <div className="ik-band" aria-hidden="true"><div>{band ?? <BandWaves once />}</div></div>
        {!phone && (
          <header className="ik-top uep-chrome" data-testid="insights-top-bar">
            {inBar && titleRow}
            {search ?? <GlobalSearch apps={apps} compact brief={inBar} here={here} />}
            {!inBar && <span className="ik-spacer" />}
            {exportButton}
            {tools}
            <NotificationCenter user={user} />
            <AccountButton className="ik-avatar" user={user} onSignOut={signOut} />
          </header>
        )}
        <div className={`ik-stage ${stageClass}`.trim()}>
          {!inBar && titleRow}
          {children}
        </div>
      </div>
    </TipProvider>
  )
}
