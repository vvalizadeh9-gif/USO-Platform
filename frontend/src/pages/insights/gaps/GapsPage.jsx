import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import { fmtCount } from '../../../components/insights-kit/format'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { canSeeMojri } from '../../../lib/roles'
import { useFetch } from '../../drivetest/dashboard/hooks'
import GapCard from './GapCard'
import GapPanel from './GapPanel'
import { cardsFor, lensOf, squareSize, villages } from './model'
import '../../../styles/gaps.css'

/** The map left this page (UEP-13); its old link still finds it. */
export default function GapsPage() {
  const [search] = useSearchParams()
  if (search.get('tab') === 'map') return <Navigate to="/reports/map" replace />
  return <Gaps asked={search.get('lens')} />
}

/**
 * Insights › Lifecycle gaps (UEP-80): where villages are stuck between the
 * drive test and the two approvals. Three cards with two gaps each, and who
 * holds a gap in a panel at the side. Figures from `GET /gaps/overview`.
 */
function Gaps({ asked }) {
  const { user } = useAuth()
  const [lens, setLens] = useState(() => lensOf(asked))
  const [opened, setOpened] = useState(null)
  const overview = useFetch('/gaps/overview', { lens })
  const { data, error, reload } = overview
  const page = useFileExport()
  const panel = useFileExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const cards = cardsFor(canSeeMojri(user))
  // With two cards a square of the usual height would be too wide.
  const rows = cards.length > 2 ? 5 : 4
  const size = data ? squareSize(cards.flatMap((card) => card.gaps.map((key) => data.gaps[key]).filter(Boolean))) : 1

  return (
    <InsightsPage
      title="Lifecycle gaps"
      aside={data && <><i className="ik-key is-rejected" />1 square is {villages(size)}<span className="gaps-total-of"><b>{fmtCount(data.totals.eligible)}</b> drive-tested villages</span></>}
      onExport={mayExport ? () => page.save('/gaps/export.xlsx', {}, 'UEP-Lifecycle-gaps.xlsx') : undefined}
      exporting={page.busy}
      exportOff={!data}
    >
      {!data && error && <InsightsFailed error={error} what="Lifecycle gaps" onRetry={reload} />}
      {!data && !error && <Bones count={cards.length} />}
      {data && (
        <div className="gaps-cards" style={{ '--n': cards.length }}>
          {cards.map((card) => (
            <GapCard key={card.key} card={card} data={data} size={size} rows={rows} canImport={can(user, FEATURE.MOJRI_UPLOAD, 'edit')} onOpen={setOpened} />
          ))}
        </div>
      )}
      {data && opened && (
        <GapPanel gapKey={opened} overview={overview} lens={lens} onLens={setLens} mayOpenSites={can(user, FEATURE.EXPLORER)}
          onExport={mayExport ? (params) => panel.save('/gaps/villages.xlsx', params, 'UEP-Lifecycle-gaps-villages.xlsx') : undefined}
          exporting={panel.busy} onClose={() => setOpened(null)} />
      )}
    </InsightsPage>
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
