// Insights › Map (UEP-71): the page around the coverage map. The layer, Show
// and As switches live in the map's left column and write ?tab= / ?measure=.
import { useSearchParams } from 'react-router-dom'
import PageHeader from '../../../components/PageHeader'
import { useInsights } from '../../../components/insights/useInsights'
import { pageNote } from '../../../components/insights/insightsModel'
import { useAuth } from '../../../context/AuthContext'
import { useFillPage } from '../../../components/pageMode'
import { RpCard } from '../shared/parts'
import CoverageMap from './CoverageMap'
import { mapOf, measureOf } from './coverageMap'
import '../../../styles/insights.css'

export default function MapPage() {
  const { user } = useAuth()
  useFillPage()
  const [params, setParams] = useSearchParams()
  const map = mapOf(params.get('tab')).key
  const measure = measureOf(params.get('measure')).key
  const write = (change) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    change(next)
    return next
  }, { replace: true })
  const pickMap = (key) => write((next) => {
    if (key === 'dt') next.delete('tab')
    else next.set('tab', key)
    next.delete('province')
  })
  const pickMeasure = (key) => write((next) => {
    if (key === 'done_pct') next.delete('measure')
    else next.set('measure', key)
  })
  const { data, error, loading, retry } = useInsights('/gaps/map')
  return (
    <div className="ins ins-mappage">
      <PageHeader title="Map" note={pageNote(user, 'approval rate on the map')} />
      <main className="ins-main">
        {data
          ? <CoverageMap data={data} map={map} measure={measure} initial={params.get('province')} onMap={pickMap} onMeasure={pickMeasure} />
          : <RpCard label="Map" loading={loading} error={error} onRetry={retry} />}
      </main>
    </div>
  )
}
