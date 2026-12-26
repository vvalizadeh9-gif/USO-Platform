// Rollout today (UEP-55, drawn anew in UEP-101): the Viewer's landing page. One
// screen: this month, all villages from assigned to accepted, and where ICT and
// CRA approval is highest and lowest.
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import { useRpData } from '../insights/shared/hooks'
import Approvals from './Approvals'
import MonthTile from './MonthTile'
import RolloutCurve from './RolloutCurve'
import '../../styles/rollout.css'

export default function RolloutToday() {
  const { data, error, retry } = useRpData('/kpi/rollout')
  return (
    <InsightsPage title="Rollout today" className="rt-page" stageClass="rt">
      {!data && error && <InsightsFailed onRetry={retry} what="Rollout today" />}
      {!data && !error && <Bones />}
      {data && (
        <>
          <section className="rt-tiles" aria-label={`This month, ${data.month.label}`}>
            {data.strip.map((tile) => <MonthTile key={tile.key} tile={tile} />)}
          </section>
          <div className="rt-board">
            <RolloutCurve steps={data.funnel.steps} />
            <Approvals provinces={data.provinces} />
          </div>
        </>
      )}
    </InsightsPage>
  )
}

function Bones() {
  const bones = (key) => <div key={key} className={`ik-card ik-bones is-${key}`}><i /><i /></div>
  return (
    <>
      <div className="rt-tiles">{['a', 'b', 'c', 'd'].map(bones)}</div>
      <div className="rt-board">{['funnel', 'provinces'].map(bones)}</div>
      <p className="sr-only" role="status">Loading Rollout today</p>
    </>
  )
}
