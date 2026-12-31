import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { canSeeMojri } from '../../../lib/roles'
import { useFetch } from '../../drivetest/dashboard/hooks'
import GapCard from './GapCard'
import GapPanel from './GapPanel'
import { cardsFor, lensOf } from './model'
import '../../../styles/gaps.css'

/** The map left this page (UEP-13); its old link still finds it. */
export default function GapsPage() {
  const { user } = useAuth()
  const [search] = useSearchParams()
  if (search.get('tab') === 'map') return <Navigate to="/reports/map" replace />
  // Someone with these gaps and no Status has them as a page of their own.
  if (!can(user, FEATURE.INSIGHTS_STATUS)) return <GapsAlone asked={search.get('lens')} mayExport={can(user, FEATURE.EXPORTS)} />
  return <Navigate to={`/reports/status?${new URLSearchParams({ tab: 'missing', ...(search.get('lens') ? { lens: search.get('lens') } : {}) })}`} replace />
}

function GapsAlone({ asked, mayExport }) {
  const { busy, save } = useFileExport()
  return (
    <InsightsPage title="Lifecycle gaps" onExport={mayExport ? () => save('/gaps/export.xlsx', {}, 'UEP-Lifecycle-gaps.xlsx') : undefined} exporting={busy}>
      <GapsBoard asked={asked} />
    </InsightsPage>
  )
}

/**
 * Status › Missing approvals (Lifecycle gaps, UEP-80): where villages are stuck between the
 * drive test and the two approvals. Three cards with two gaps each, and who
 * holds a gap in a panel at the side. Figures from `GET /gaps/overview`.
 */
export function GapsBoard({ asked }) {
  const { user } = useAuth()
  const [lens, setLens] = useState(() => lensOf(asked))
  const [opened, setOpened] = useState(null)
  const overview = useFetch('/gaps/overview', { lens })
  const { data, error, reload } = overview
  const panel = useFileExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const cards = cardsFor(canSeeMojri(user))

  return (
    <>
      {!data && error && <InsightsFailed error={error} what="Lifecycle gaps" onRetry={reload} />}
      {!data && !error && <Bones count={cards.length} />}
      {data && (
        <div className="gaps-cards" style={{ '--n': cards.length }}>
          {cards.map((card) => (
            <GapCard key={card.key} card={card} data={data} canImport={can(user, FEATURE.MOJRI_UPLOAD, 'edit')} onOpen={setOpened} />
          ))}
        </div>
      )}
      {data && opened && (
        <GapPanel gapKey={opened} overview={overview} lens={lens} onLens={setLens} mayOpenSites={can(user, FEATURE.EXPLORER)}
          onExport={mayExport ? (params) => panel.save('/gaps/villages.xlsx', params, 'UEP-Lifecycle-gaps-villages.xlsx') : undefined}
          exporting={panel.busy} onClose={() => setOpened(null)} />
      )}
    </>
  )
}

function Bones({ count }) {
  return (
    <>
      <div className="gaps-cards is-bones" style={{ '--n': count }}>
        {Array.from({ length: count }, (_, i) => <div key={i} className="ik-card ik-bones"><i /><i /></div>)}
      </div>
      <p className="sr-only" role="status">Loading Lifecycle gaps</p>
    </>
  )
}
