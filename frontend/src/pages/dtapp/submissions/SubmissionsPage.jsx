import { useCallback, useMemo, useRef, useState } from 'react'
import DtAppPage from '../DtAppPage'
import KeepViews from '../KeepViews'
import { useDecisions } from '../useDecisions'
import { useExport } from '../useExport'
import { useLoad } from '../useLoad'
import * as api from './api'
import BatchesView from './BatchesView'
import FollowUpView from './FollowUpView'
import ImportPanel from './ImportPanel'
import LetterPanel from './LetterPanel'
import LetterTextPanel from './LetterTextPanel'
import NoSsvView from './NoSsvView'
import OwnerPanel from './OwnerPanel'
import ReadyView from './ReadyView'
import SharePanel from './SharePanel'
import { SubmissionsContext } from './submissionsContext'
import VillagesView from './VillagesView'

const READY = { value: 'ready', label: 'Ready' }
const BATCHES = { value: 'batches', label: 'Batches' }
const FOLLOW = { value: 'follow-up', label: 'Follow up' }
const NO_SSV = { value: 'no-ssv', label: 'No SSV' }
const VILLAGES = { value: 'villages', label: 'Your villages' }

/** The views somebody has: a coordinator who only reads has their own list;
 * "No SSV" is there when it has rows. */
function viewsFor(summary, noSsv) {
  if (summary.scoped) return [VILLAGES, BATCHES]
  const { late } = summary.follow_up
  const follow = late ? { ...FOLLOW, label: <>Follow up <b className="dta-bad">{late}</b></> } : FOLLOW
  return [READY, BATCHES, follow, ...(noSsv ? [NO_SSV] : [])]
}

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

  const noSsv = Boolean(cpm.data && (cpm.data.rows.length || cpm.data.mismatch.length))
  const page = useMemo(() => {
    if (!summary) return null
    const options = viewsFor(summary, noSsv || view === NO_SSV.value)
    const value = options.some((o) => o.value === view) ? view : options[0].value
    return {
      summary, decisions, viewReload, value,
      canAct: summary.can_act,
      openPanel: setPanel,
      views: { value, onChange: onView, options },
    }
  }, [summary, decisions, noSsv, view, onView])

  // The button holds its place from the start, or the steps beside it would move.
  if (!page) return <DtAppPage title="Submissions" load={figures} onExport={onExport} exportOff what="Submissions">{null}</DtAppPage>
  return (
    <SubmissionsContext.Provider value={page}>
      <KeepViews id={page.value}>
        {page.value === 'ready' && <ReadyView find={find} />}
        {page.value === 'batches' && <BatchesView number={number} onBatch={onBatch} find={find} />}
        {page.value === 'follow-up' && <FollowUpView find={find} />}
        {page.value === 'no-ssv' && <NoSsvView list={cpm} find={find} />}
        {page.value === 'villages' && <VillagesView find={find} />}
      </KeepViews>
      {panel && <Panel panel={panel} onClose={closePanel} onSaved={onSaved} />}
    </SubmissionsContext.Provider>
  )
}
