import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { connection } from '../api/connection'
import ErrorBoundary from '../components/ErrorBoundary'
import { useAuth } from '../context/AuthContext'
import { useApplyTheme } from '../shell/theme'
import { useSessionKeepAlive } from '../shell/useSessionKeepAlive'
import Symbol from './kit/Symbol'
import { fetchPages } from './pageFiles'
import './PageMissing'
import { phoneOs } from './phoneOs'
import AccountSheet from './shell/AccountSheet'
import ExportSheet from './shell/ExportSheet'
import { FrameContext } from './shell/frame'
import { markPlace, placeOf, useLayers } from './shell/history'
import { refreshPage } from './shell/refresh'
import { Bones } from './shell/States'
import { usePull } from './shell/usePull'
import '../styles/phone.css'

const AGAIN_AFTER_MS = 30_000
const PAGES_AFTER_MS = 2_500
/** The page behind a sheet takes no press and no focus. */
const HELD = { inert: '' }

/** Reads the open page again when the phone or UEP comes back. */
function useComeBack() {
  useEffect(() => {
    let left = 0
    const onSeen = () => {
      if (document.visibilityState === 'hidden') left = Date.now()
      else if (left && Date.now() - left > AGAIN_AFTER_MS) refreshPage()
    }
    const stop = connection.onBack(refreshPage)
    window.addEventListener('online', refreshPage)
    document.addEventListener('visibilitychange', onSeen)
    return () => {
      stop()
      window.removeEventListener('online', refreshPage)
      document.removeEventListener('visibilitychange', onSeen)
    }
  }, [])
}

/** The other pages are fetched when the first one has had its turn. */
function useAllPages() {
  useEffect(() => {
    const wait = setTimeout(fetchPages, PAGES_AFTER_MS)
    return () => clearTimeout(wait)
  }, [])
}

/** Marks each entry for the arrow at the top, and starts the age of the
 * figures anew on another page. */
function usePlaces() {
  const location = useLocation(), place = placeOf(location)
  useLayoutEffect(() => { markPlace(location) }, [location])
  useLayoutEffect(() => { connection.turnPage() }, [place])
}

/** Every signed-in page on a phone (UEP-93). The computer's frame is
 * shell/AppShell.jsx; the pages are chosen in App.jsx. */
export default function PhoneShell() {
  const { user } = useAuth(), { pathname } = useLocation()
  const { sheet } = useLayers()
  const [spoken, setSpoken] = useState('')
  const [sheets, setSheets] = useState(null)
  const frame = useMemo(() => ({ speak: setSpoken, sheets }), [sheets])
  const root = useRef(null), os = useMemo(() => phoneOs(), [])
  useApplyTheme('light')
  useSessionKeepAlive(Boolean(user))
  usePlaces()
  useAllPages()
  useComeBack()
  const pulled = usePull(root, refreshPage, !sheet)
  return (
    <FrameContext.Provider value={frame}>
      <div className="pn" data-os={os}>
        <p className="pn-hush" role="status">{spoken}</p>
        {pulled > 0 && <span className={`pn-pull${pulled >= 1 ? ' is-on' : ''}`} style={{ '--n': pulled }} aria-hidden="true"><Symbol name="renew" size={22} /></span>}
        <div ref={root} className="pn-layers" {...(sheet && HELD)}>
          <ErrorBoundary level="page" resetKey={pathname}>
            <Suspense fallback={<div className="pn-view"><Bones /></div>}><Outlet /></Suspense>
          </ErrorBoundary>
        </div>
        <div ref={setSheets} className="pn-sheets" />
        {sheet?.name === 'me' && <AccountSheet />}
        {sheet?.name === 'export' && <ExportSheet file={sheet.file} />}
      </div>
    </FrameContext.Provider>
  )
}
