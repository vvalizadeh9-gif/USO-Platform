import { useCallback, useEffect, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import Finder from './Finder'
import { useAdmin } from './adminContext'
import Waves from './Waves'
import { Quiet } from './parts'

const PLAY = 'M8 5l11 7-11 7z'
const PAUSE = 'M7 5h3v14H7zM14 5h3v14h-3z'

function MotionSwitch() {
  const { moving, setMoving } = useAdmin()
  const label = moving ? 'Pause motion' : 'Play motion'
  return (
    <button type="button" className="ik-icon-button" aria-label={label} title={label} onClick={() => setMoving(!moving)}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d={moving ? PAUSE : PLAY} fill="currentColor" /></svg>
    </button>
  )
}

/** Reading, or could not read. Nothing once there is something to show. */
export function PageWait({ error, onRetry }) {
  if (!error) return <p className="adm-wait" role="status">Loading</p>
  if (error === 'denied') return <p className="adm-wait">You do not have access to this page.</p>
  return <div className="adm-wait" role="alert"><p>This page could not be loaded.</p><Quiet onClick={onRetry}>Try again</Quiet></div>
}

/**
 * The frame of an Admin page (UEP-84): the Insights frame with the finder in
 * place of the search, and a band that moves. `head` replaces the title row.
 */
export default function AdminPage({ title, switcher, filters, head, className = '', children }) {
  const [finding, setFinding] = useState(false)
  useEffect(() => {
    const key = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinding(true) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const close = useCallback(() => setFinding(false), [])
  return (
    <InsightsPage title={title} switcher={switcher} filters={filters} head={head} className={`adm-page ${className}`} stageClass="adm-app" band={<Waves />} tools={<MotionSwitch />}
      search={<button type="button" className="adm-ask" onClick={() => setFinding(true)}><Glyph name="search" size={20} />What do you want to do?<kbd>Ctrl K</kbd></button>}>
      {children}
      {finding && <Finder onClose={close} />}
    </InsightsPage>
  )
}
