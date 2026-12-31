import { useCallback, useMemo, useRef, useState } from 'react'
import DtAppPage from '../DtAppPage'
import KeepViews from '../KeepViews'
import { useDecisions } from '../useDecisions'
import { useExport } from '../useExport'
import { useLoad } from '../useLoad'
import * as api from './api'
import BatchesView from './BatchesView'
import ImportPanel from './ImportPanel'
import LetterPanel from './LetterPanel'
import LetterTextPanel from './LetterTextPanel'
import OwnerPanel from './OwnerPanel'
import ReadyView from './ReadyView'
import SharePanel from './SharePanel'
import { SubmissionsContext } from './submissionsContext'
import VillagesView from './VillagesView'

const READY = { value: 'ready', label: 'To send' }
const BATCHES = { value: 'batches', label: 'Batches' }
const VILLAGES = { value: 'villages', label: 'Your villages' }

/** Two views: what can go to ICT, and the batches that went. A coordinator who
 * only reads has their own list first. */
const viewsFor = (summary) => [summary.scoped ? VILLAGES : READY, BATCHES]
/** The views of before, where their rows are now: [view, starts filtered]. */
const MOVED = { 'follow-up': 'batches', 'no-ssv': 'ready' }

function Panel({ panel, onClose, onSaved }) {
  const { kind, ...rest } = panel
  const common = { onClose, onSaved }
  if (kind === 'share') return <SharePanel {...rest} onClose={onClose} />
  if (kind === 'letter') return <LetterPanel number={rest.number} kind={rest.letter} saved={rest.saved} {...common} />
  if (kind === 'text') return <LetterTextPanel {...rest} onClose={onClose} />
  if (kind === 'owner') return <OwnerPanel {...common} />
  return <ImportPanel {...common} />
}

/**
 * Submissions: drive-tested villages sent to ICT in batches, one letter each,
 * and what Mojri says about them later (UEP-83).
 *
 * @param {{ view: string, onView: (view: string) => void, number?: number, onBatch: (number: number) => void, find?: string }} props
 */
export default function SubmissionsPage({ view, onView, number, onBatch, find }) {
  const figures = useLoad(api.fetchSummary, 'summary', { memo: 'dt:submissions-summary' })
  const cpm = useLoad(api.fetchCpmOnly, 'cpm-only')
  const [panel, setPanel] = useState(null)
  const viewReload = useRef(null)
  const { reload: reloadFigures } = figures
  const reloadAll = useCallback(() => Promise.all([reloadFigures(), viewReload.current?.()]), [reloadFigures])
  const decisions = useDecisions(reloadAll)
  const summary = figures.data
  const { say } = decisions

  const { onExport } = useExport(() => null)

  const closePanel = useCallback(() => setPanel(null), [])
  const onSaved = useCallback((text) => {
    setPanel(null)
    say(text)
    reloadAll()
  }, [say, reloadAll])

  const page = useMemo(() => {
    if (!summary) return null
    const options = viewsFor(summary)
    const asked = MOVED[view] ?? view
    const value = options.some((o) => o.value === asked) ? asked : options[0].value
    return {
      summary, decisions, viewReload, value,
      canAct: summary.can_act,
      openPanel: setPanel,
      views: { value, onChange: onView, options },
    }
  }, [summary, decisions, view, onView])

  // The button holds its place from the start, or the steps beside it would move.
  if (!page) return <DtAppPage title="Submissions" load={figures} onExport={onExport} exportOff what="Submissions">{null}</DtAppPage>
  return (
    <SubmissionsContext.Provider value={page}>
      <KeepViews id={page.value}>
        {page.value === 'ready' && <ReadyView find={find} blocked={cpm} startsBlocked={view === 'no-ssv'} />}
        {page.value === 'batches' && <BatchesView number={number} onBatch={onBatch} find={find} late={view === 'follow-up'} />}
        {page.value === 'villages' && <VillagesView find={find} />}
      </KeepViews>
      {panel && <Panel panel={panel} onClose={closePanel} onSaved={onSaved} />}
    </SubmissionsContext.Provider>
  )
}
