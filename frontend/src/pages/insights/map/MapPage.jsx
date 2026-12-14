// Insights › Map (UEP-48): the page around the coverage map. The header's
// tabs switch ICT by province / CRA by region (?tab=ict|cra).
import { useSearchParams } from 'react-router-dom'
import PageHeader from '../../../components/PageHeader'
import QueryTabs from '../../../components/insights/QueryTabs'
import { useInsights } from '../../../components/insights/useInsights'
import { pageNote } from '../../../components/insights/insightsModel'
import { useAuth } from '../../../context/AuthContext'
import { useFillPage } from '../../../components/pageMode'
import { RpCard } from '../shared/parts'
import CoverageMap from './CoverageMap'
import { MAPS } from './coverageMap'
import '../../../styles/insights.css'

export default function MapPage() {
  const { user } = useAuth()
  useFillPage()
  const [params] = useSearchParams()
  const map = params.get('tab') === 'cra' ? 'cra' : 'ict'
  const { data, error, loading, retry } = useInsights('/gaps/map')
  return (
    <div className="ins ins-mappage">
      <PageHeader
        title="Map"
        note={pageNote(user, 'approval rate on the map')}
        tabs={<QueryTabs tabs={MAPS.map((m) => ({ id: m.key, label: m.label }))} value={map} label="Map" />}
      />
      <main className="ins-main">
        {data ? <CoverageMap data={data} map={map} initial={params.get('province')} /> : <RpCard label="Map" loading={loading} error={error} onRetry={retry} />}
      </main>
    </div>
  )
}
