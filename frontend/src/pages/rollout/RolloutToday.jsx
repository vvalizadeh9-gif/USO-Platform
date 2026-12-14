// Rollout today (UEP-55): the Viewer's landing page. One screen: this month,
// the funnel from assigned to fully accepted, and the provinces that lead and lag.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../api/client'
import Icon from '../../components/Icon'
import { useFillPage } from '../../components/pageMode'
import { useToast } from '../../context/ToastContext'
import { detailMessage } from '../../lib/apiError'
import { useRpData } from '../insights/shared/hooks'
import { RpCard } from '../insights/shared/parts'
import { shortName } from '../insights/map/coverageMap'
import Count from './Count'
import Funnel from './Funnel'
import { barWidth, clock, pill, provinceLink, sparkHeights } from './rolloutModel'
import '../../styles/rollout.css'

const LISTS = [
  ['Most fully accepted', 'By number', 'number', 'top'],
  ['Highest rate', 'By % of own villages', 'rate', 'top'],
  ['Fewest fully accepted', 'By number', 'number', 'bottom'],
  ['Lowest rate', 'By % of own villages', 'rate', 'bottom'],
]

export default function RolloutToday() {
  useFillPage()
  const { data, error, loading, retry } = useRpData('/kpi/rollout')
  if (!data) {
    return <main className="rt"><RpCard label="Rollout today" loading={loading} error={error} onRetry={retry} /></main>
  }
  return (
    <main className="rt">
      <Overview data={data} />
      <section className="rt-card rt-hero rt-rise" style={{ '--i': 1 }} aria-label="Rollout funnel">
        <h2 className="rt-sr">Funnel</h2>
        <Funnel funnel={data.funnel} />
      </section>
      <section className="rt-card rt-rise" style={{ '--i': 2 }} aria-labelledby="rt-provinces">
        <div className="rt-ch">
          <h2 id="rt-provinces">Provinces</h2>
          <span>Fully accepted · click a province to open it in Insights</span>
        </div>
        <div className="rt-lists">
          {LISTS.map(([title, note, field, end]) => (
            <ProvinceList key={title} title={title} note={note} rate={field === 'rate'} group={data.provinces[field]} end={end} />
          ))}
        </div>
      </section>
    </main>
  )
}

function Overview({ data }) {
  const { month, strip } = data
  return (
    <section className="rt-card rt-ov rt-rise" style={{ '--i': 0 }} aria-label="This month">
      <div className="rt-title">
        <h1>Overview</h1>
        <span>This month</span>
        <span>{month.label}, day {month.day} of {month.days}</span>
      </div>
      {strip.map((tile, i) => <Tile key={tile.key} tile={tile} index={i} />)}
      <div className="rt-right">
        <Subscribe initial={data.subscribed} />
        <span>Live, updated {clock(data.generated_at)}</span>
      </div>
    </section>
  )
}

function Tile({ tile, index }) {
  const change = pill(tile.delta)
  const heights = sparkHeights(tile.series)
  return (
    <div className="rt-kv" style={{ '--i': index }}>
      <span className="rt-label">{tile.label}</span>
      <div className="rt-kr">
        <b>{tile.now == null ? '—' : <Count value={tile.now} />}</b>
        <span className="rt-spark" role="img" aria-label={`${tile.label}, last six months: ${tile.series.map((v) => v ?? 'not recorded').join(', ')}`}>
          {heights.map((h, j) => <i key={j} style={{ height: `${h}%`, '--j': j }} />)}
        </span>
      </div>
      {change && (
        <span className="rt-pill" aria-label={change.label}>
          <Icon name={change.up ? 'arrow--up' : 'arrow--down'} size={16} />{change.text}
        </span>
      )}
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
    <button type="button" className="rt-send" aria-pressed={on} onClick={toggle}>
      <Icon name="email" size={16} />
      <span>{on ? 'Every Monday, 08:00' : 'Send me this every Monday'}</span>
    </button>
  )
}

function ProvinceList({ title, note, rate, group, end }) {
  return (
    <div className={`rt-lb${end === 'bottom' ? ' is-low' : ''}`}>
      <h3><b>{title}</b><span>{note}</span></h3>
      {group[end].map((row, i) => (
        <Link key={row.key} to={provinceLink(row.key)} className="rt-lr" style={{ '--r': i }}>
          <em>{row.rank}</em>
          <span>{shortName(row.name)}</span>
          <i className="rt-mb"><i style={{ width: `${barWidth(row.value, group.max)}%` }} /></i>
          <b>{rate ? `${Math.round(row.value)}%` : row.value.toLocaleString('en-US')}</b>
        </Link>
      ))}
    </div>
  )
}
