import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatNumber } from '../../lib/numbers'
import { STEP_LINK, clock, passText, pill, provinceLink, stepLabel } from '../../pages/rollout/rolloutModel'
import { shortName } from '../../pages/insights/map/coverageMap'
import { Words } from '../kit/Controls'
import { Lines } from '../kit/Figures'
import { Tile } from '../kit/Symbol'
import { TONE } from '../kit/tones'
import Screen from '../shell/Screen'
import { Loaded } from '../shell/States'
import { useRead } from '../shell/useRead'
import HomeHead from './HomeHead'

/** The six months behind a number, this one last. */
function Spark({ series }) {
  const top = Math.max(1, ...series.map((n) => n ?? 0))
  return <span className="pn-spark" aria-hidden="true">{series.map((n, i) => <i key={i} style={{ height: `${(100 * (n ?? 0)) / top}%` }} />)}</span>
}

function Month({ month, strip }) {
  return (
    <section className="pn-card pn-phase is-tight">
      <h2><Tile app="monthly-plan" tone="monthly-plan" solid />{month.label}, day {month.day} of {month.days}</h2>
      <div className="pn-cells n4">
        {strip.map(({ key, label, now, delta, series }) => {
          const change = pill(delta)
          return (
            <div key={key}>
              <b>{formatNumber(now)}{change && <em className={change.up ? 'is-up' : 'pn-late'} aria-label={change.label}> {change.up ? '+' : '−'}{change.text}</em>}</b>
              <span>{label}</span><Spark series={series} />
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Funnel({ funnel: { steps, bottleneck } }) {
  const navigate = useNavigate(), [first] = steps, drop = steps.find(({ key }) => key === bottleneck)
  const rows = steps.map((step) => ({
    key: step.key, name: step.label, note: passText(step), isLate: step.key === bottleneck, n: step.villages, tone: step.key === 'on_air' ? TONE.air : step === first ? TONE.ink : TONE.good,
    more: step.this_month == null ? '' : `+${formatNumber(step.this_month)}`,
    onPress: () => navigate(STEP_LINK[step.key]), spoken: stepLabel(step, first.villages),
  }))
  return <section className="pn-card pn-grow is-chart"><h2>From assigned to accepted<small>Villages, all time{drop && `. Biggest drop: ${drop.label}`}</small></h2><Lines rows={rows} /></section>
}

function Provinces({ provinces, measure }) {
  const navigate = useNavigate()
  const group = provinces[measure], isRate = measure === 'rate'
  const rowsOf = (end) => group[end].map((row) => ({
    key: row.key, name: `${row.rank}. ${shortName(row.name)}`, n: row.value, text: isRate ? `${Math.round(row.value)}%` : undefined, onPress: () => navigate(provinceLink(row.key)),
  }))
  return (
    <section className="pn-card pn-grow is-chart">
      <h2>{isRate ? 'Provinces by share accepted' : 'Provinces by accepted villages'}</h2>
      <h3>Highest</h3><Lines label="Highest" max={group.max} rows={rowsOf('top')} />
      <h3>Lowest</h3><Lines label="Lowest" max={group.max} rows={rowsOf('bottom')} />
    </section>
  )
}

const PARTS = [{ value: 'steps', label: 'Steps' }, { value: 'number', label: 'Provinces' }, { value: 'rate', label: 'Provinces, %' }]
/** The charts take turns, so the page fits one screen. */
function Charts({ data }) {
  const [part, setPart] = useState(PARTS[0].value)
  return (
    <>
      <div className="pn-tools"><Words label="Chart" options={PARTS} value={part} onChange={setPart} /></div>
      {part === 'steps' ? <Funnel funnel={data.funnel} /> : <Provinces provinces={data.provinces} measure={part} />}
    </>
  )
}

/** Rollout today: this month, the way to accepted, the provinces ahead and behind. */
export default function RolloutPage() {
  const read = useRead('/kpi/rollout')
  return (
    <Screen title="Rollout today" head={<HomeHead title="Rollout today" note={read.data && `Updated ${clock(read.data.generated_at)}, villages`} />}>
      <Loaded read={read} shape="home">
        {(data) => <div className="pn-fit"><Month month={data.month} strip={data.strip} /><Charts data={data} /></div>}
      </Loaded>
    </Screen>
  )
}
