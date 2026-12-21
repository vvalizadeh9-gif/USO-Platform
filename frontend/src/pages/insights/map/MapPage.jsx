// Insights › Map (UEP-48): the page around the coverage map. The header's
// tabs switch Drive test / ICT / CRA / ICT + CRA (?tab=dt|ict|cra|both).
import { useSearchParams } from 'react-router-dom'
import PageHeader from '../../../components/PageHeader'
import QueryTabs from '../../../components/insights/QueryTabs'
import { useInsights } from '../../../components/insights/useInsights'
import { pageNote } from '../../../components/insights/insightsModel'
import { useAuth } from '../../../context/AuthContext'
import { useFillPage } from '../../../components/pageMode'
import { RpCard } from '../shared/parts'
import CoverageMap from './CoverageMap'
import { MAPS, MEASURES, mapOf, measureOf } from './coverageMap'
import '../../../styles/insights.css'

export default function MapPage() {
  const { user } = useAuth()
  useFillPage()
  const [params, setParams] = useSearchParams()
  const map = mapOf(params.get('tab')).key
  const measure = measureOf(params.get('measure')).key
  const pickMeasure = (key) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    if (key === 'done_pct') next.delete('measure')
    else next.set('measure', key)
    return next
  }, { replace: true })
  const { data, error, loading, retry } = useInsights('/gaps/map')
  return (
    <div className="ins ins-mappage">
      <PageHeader
        title="Map"
        note={pageNote(user, 'approval rate on the map')}
        tabs={<QueryTabs tabs={MAPS.map((m) => ({ id: m.key, label: m.label }))} value={map} label="Map" />}
      />
      <main className="ins-main">
        <div className="ins-measure" role="group" aria-label="Measure">
          <span className="ins-label">Measure</span>
          {MEASURES.map((m) => (
            <button key={m.key} type="button" aria-pressed={measure === m.key} onClick={() => pickMeasure(m.key)}>{m.label}</button>
          ))}
        </div>
        {data ? <CoverageMap data={data} map={map} measure={measure} initial={params.get('province')} /> : <RpCard label="Map" loading={loading} error={error} onRetry={retry} />}
      </main>
    </div>
  )
}
