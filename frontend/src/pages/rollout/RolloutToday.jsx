// Rollout today (UEP-55): the Viewer's landing page. One screen: this month,
// the funnel from assigned to accepted, and the provinces that lead and lag.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../api/client'
import Icon from '../../components/Icon'
import InsightsCard from '../../components/insights-kit/InsightsCard'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useToast } from '../../context/ToastContext'
import { detailMessage } from '../../lib/apiError'
import { formatNumber } from '../../lib/numbers'
import { useRpData } from '../insights/shared/hooks'
import { shortName } from '../insights/map/coverageMap'
import Count from './Count'
import Funnel from './Funnel'
import { barWidth, clock, pill, provinceLink, sparkHeights } from './rolloutModel'
import '../../styles/work-kit.css'
import '../../styles/rollout.css'

const MEASURES = [{ value: 'number', label: 'Number' }, { value: 'rate', label: 'Share' }]
const ENDS = [['top', 'Highest'], ['bottom', 'Lowest']]

export default function RolloutToday() {
  const { data, error, retry } = useRpData('/kpi/rollout')
  return (
    <InsightsPage title="Rollout today" className="rt-page" stageClass="rt"
      aside={data && `${data.month.label}, day ${data.month.day} of ${data.month.days}. Updated ${clock(data.generated_at)}`}
      switcher={data && <Subscribe initial={data.subscribed} />}>
      {!data && error && <InsightsFailed onRetry={retry} what="Rollout today" />}
      {!data && !error && <Bones />}
      {data && (
        <>
          <section className="rt-tiles" aria-label="This month">
            {data.strip.map((tile) => <Tile key={tile.key} tile={tile} />)}
          </section>
          <div className="rt-board">
            <InsightsCard area="funnel" title="From assigned to accepted" beside={<span className="ik-quiet">villages, all time</span>}>
              <Funnel funnel={data.funnel} />
            </InsightsCard>
            <Provinces provinces={data.provinces} />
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

/** One result of this month, against last month, over six months. */
function Tile({ tile }) {
  const change = pill(tile.delta)
  return (
    <div className="ik-card rt-tile">
      <span>{tile.label} <small>this month</small></span>
      <b>{tile.now == null ? '—' : <Count value={tile.now} />}</b>
      {change && (
        <span className={`rt-change${change.up ? '' : ' is-down'}`} aria-label={change.label}>
          <Icon name={change.up ? 'arrow--up' : 'arrow--down'} size={16} />{change.text}
        </span>
      )}
      <span className="rt-spark" role="img" aria-label={`${tile.label}, last six months: ${tile.series.map((v) => v ?? 'not recorded').join(', ')}`}>
        {sparkHeights(tile.series).map((h, j) => <i key={j} style={{ height: `${h}%` }} />)}
      </span>
    </div>
  )
}

function Subscribe({ initial }) {
  const toast = useToast()
  const [on, setOn] = useState(initial)
  const toggle = async () => {
    try {
      const { data } = await api.put('/kpi/rollout/subscription', { subscribed: !on })
      setOn(data.subscribed)
      toast.success(data.subscribed ? 'Every Monday, 08:00' : 'No more Monday emails')
    } catch (err) {
      toast.error('Could not change this', detailMessage(err, 'Please try again.'))
    }
  }
  return (
    <button type="button" className="wk-white rt-send" aria-pressed={on} onClick={toggle}>
      <Icon name={on ? 'checkmark' : 'email'} size={20} />
      <span>{on ? 'Every Monday, 08:00' : 'Send me this every Monday'}</span>
    </button>
  )
}

/** The three provinces that lead and the three that lag, by accepted villages
 * or by their share of the province's own; each opens the Map. */
function Provinces({ provinces }) {
  const [measure, setMeasure] = useState('number')
  const group = provinces[measure]
  const text = (value) => (measure === 'rate' ? `${Math.round(value)}%` : formatNumber(value))
  return (
    <InsightsCard area="provinces" title="Provinces" tools={<WordSwitch small label="Count" options={MEASURES} value={measure} onChange={setMeasure} />}>
      {ENDS.map(([end, title]) => (
        <section key={end} className={`rt-list is-${end}`} aria-label={title}>
          <h3>{title}</h3>
          {group[end].map((row) => (
            <Link key={row.key} to={provinceLink(row.key)}>
              <em>{row.rank}</em>
              <span>{shortName(row.name)}</span>
              <b>{text(row.value)}</b>
              <u><i style={{ width: `${barWidth(row.value, group.max)}%` }} /></u>
            </Link>
          ))}
        </section>
      ))}
    </InsightsCard>
  )
}
