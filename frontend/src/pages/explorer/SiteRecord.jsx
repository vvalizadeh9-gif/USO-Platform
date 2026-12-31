import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import NoAccess from '../../components/NoAccess'
import { useAuth } from '../../context/AuthContext'
import CorrectPanel from './correct/CorrectPanel'
import { nextStep, stageOf, workflowActions } from './explorerModel'
import { staleList } from './listModel'
import SiteHeader from './SiteHeader'
import SiteJourney from './SiteJourney'
import SitePanel from './SitePanel'
import SitePassport from './SitePassport'
import useSiteHistory from './useSiteHistory'
import useSiteRecord from './useSiteRecord'
import VillageTable from './VillageTable'

const Bones = () => (
  <>
    <div className="ik-card ik-bones xp-passport-card" aria-hidden="true"><i /><i /></div>
    <div className="ik-card ik-bones xp-journey" aria-hidden="true"><i /><i /></div>
    <p className="sr-only" role="status">Loading the site</p>
  </>
)

const Missing = () => (
  <div className="ik-card ik-failed" role="status">
    <b>Site not found</b><span>It does not exist, or it is not one you can see.</span>
  </div>
)

/** The site's two cards and its side panel. */
function SitePage({ siteId, record, reload }) {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const linked = params.get('village')
  // ?village= lights its row; a village of the card moves or clears it.
  const [lit, setLit] = useState(linked)
  useEffect(() => setLit(linked), [linked])
  const [panel, setPanel] = useState(null)
  const history = useSiteHistory(record, true)
  const step = nextStep(workflowActions(user, record.workflow), record)
  const showLetter = (letter) => setPanel({ kind: 'letter', letter })
  return (
    <>
      <SiteHeader siteId={siteId} record={record} onHistory={() => setPanel({ kind: 'history' })}
        onCorrect={record.may_correct ? () => setPanel({ kind: 'correct', part: stageOf(record.status) === 'acceptance' ? 'ict' : 'dt' }) : undefined}
        step={step} onStep={() => setPanel({ kind: 'send' })} />
      <SitePassport record={record} lit={lit} onLight={setLit} onMore={() => setPanel({ kind: 'villages' })} />
      <SiteJourney record={record} history={history} onModify={record.may_correct ? (part) => setPanel({ kind: 'correct', part }) : undefined} onSsv={() => setPanel({ kind: 'ssv' })} />
      {record.acceptance_started && record.villages.length > 0 && (
        <VillageTable villages={record.villages} letters={record.letters} lit={lit} onLetter={showLetter} onHistory={(village) => setPanel({ kind: 'history', village })} />
      )}
      {panel?.kind === 'correct' && <CorrectPanel part={panel.part} ids={[record.id]} village={record.villages.find((v) => v.code === lit)?.id} onClose={() => setPanel(null)} onSaved={() => { staleList(); setPanel(null); reload() }} />}
      <SitePanel record={record} history={history} panel={panel?.kind === 'correct' ? null : panel} onChange={setPanel}
        onDone={() => { setPanel(null); reload() }} />
    </>
  )
}

function Site({ siteId }) {
  const { status, data, retry, reload } = useSiteRecord(siteId)
  if (status === 'forbidden') return <NoAccess />
  if (data) return <SitePage siteId={siteId} record={data} reload={reload} />
  return (
    <>
      <SiteHeader siteId={siteId} />
      {status === 'loading' ? <Bones /> : status === 'missing' ? <Missing /> : <InsightsFailed what="The site" onRetry={retry} />}
    </>
  )
}

/**
 * Explorer's site page (UEP-11, UEP-81): the site card, and one Journey card
 * with the path, its ICT and CRA lines and the answers by village. One read,
 * GET /explorer/sites/{id}. The next site is a new page: it makes its own
 * entrance.
 */
export default function SiteRecord() {
  const { workItemId } = useParams()
  return <Site key={workItemId} siteId={workItemId} />
}
