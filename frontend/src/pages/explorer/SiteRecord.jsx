import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import NoAccess from '../../components/NoAccess'
import { useAuth } from '../../context/AuthContext'
import CorrectPanel from './correct/CorrectPanel'
import { hasAnyAction, workflowActions } from './explorerModel'
import { staleList } from './listModel'
import SiteHeader from './SiteHeader'
import SiteJourney from './SiteJourney'
import SitePanel from './SitePanel'
import SitePassport from './SitePassport'
import useSiteRecord from './useSiteRecord'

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
  const actions = workflowActions(user, record.workflow)
  const showLetter = (letter) => setPanel({ kind: 'letter', letter })
  return (
    <>
      <SiteHeader siteId={siteId} record={record} onHistory={() => setPanel({ kind: 'history' })}
        onCorrect={record.may_correct ? () => setPanel({ kind: 'correct' }) : undefined}
        onTakeAction={hasAnyAction(actions) ? () => setPanel({ kind: 'action' }) : undefined} />
      <SitePassport record={record} lit={lit} onLight={setLit} onMore={() => setPanel({ kind: 'villages' })} />
      <SiteJourney record={record} lit={lit} onLetter={showLetter} onHistory={(village) => setPanel({ kind: 'history', village })} />
      {panel?.kind === 'correct' && <CorrectPanel ids={[record.id]} village={record.villages.find((v) => v.code === lit)?.id} onClose={() => setPanel(null)} onSaved={() => { staleList(); setPanel(null); reload() }} />}
      <SitePanel record={record} panel={panel?.kind === 'correct' ? null : panel} actions={actions} onChange={setPanel}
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
