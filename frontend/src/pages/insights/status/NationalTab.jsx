// Against national (the old Area tab): every member of one breakdown ranked
// on one measure by its gap to the national rate, furthest behind first. A
// member sets the page's scope and switches to Why not done.
import { useSearchParams } from 'react-router-dom'
import { SegmentedControl } from '../../../components/ui'
import { useInsights } from '../../../components/insights/useInsights'
import { RpCard } from '../shared/parts'
import { AREA_MEASURES, BREAKDOWNS, fmtGap, fmtRate, rankRows } from '../shared/model'
import { nationalQuery } from './model'

const NATIONAL_MEASURES = AREA_MEASURES.map((m) => (m.key === 'full' ? { ...m, label: 'Fully accepted' } : m))
const ORDER = ['onair', 'dt', 'ict', 'cra', 'full']
const MEASURES = ORDER.map((key) => NATIONAL_MEASURES.find((m) => m.key === key))

export default function NationalTab({ scope, own, onPick }) {
  const [params, setParams] = useSearchParams()
  const breakdown = params.get('breakdown')
  const measures = own ? MEASURES.filter((m) => m.key !== 'onair') : MEASURES
  const asked = params.get('measure')
  const measure = measures.some((m) => m.key === asked) ? asked : 'full'
  const { data, error, loading, retry } = useInsights('/kpi/area', nationalQuery(scope, breakdown))
  const set = (name, value) => {
    const next = new URLSearchParams(params)
    next.set(name, value)
    setParams(next, { replace: true })
  }

  if (!data) return <RpCard label="Against national" loading={loading} error={error} onRetry={retry} />
  const info = MEASURES.find((m) => m.key === measure)
  const national = data.national[measure]
  const { compared, low } = rankRows(data.rows, measure, national)
  const noun = BREAKDOWNS[data.breakdown]

  return (
    <section className="ins-area">
      <div className="ins-card ins-rise" style={{ '--i': 5 }}>
        <h2 className="ins-h">Ranked against national</h2>
        <p className="ins-note">Pick a breakdown and a measure. Every member is ranked against the national rate, furthest behind first.</p>
        <span className="ins-label">Breakdown</span>
        <SegmentedControl label="Breakdown" value={data.breakdown}
          options={data.breakdowns.map((key) => ({ key, label: BREAKDOWNS[key].label }))}
          onChange={(key) => set('breakdown', key)} />
        <span className="ins-label">Measure</span>
        <SegmentedControl label="Measure" value={measure}
          options={measures.map((m) => ({ key: m.key, label: m.label }))}
          onChange={(key) => set('measure', key)} />
      </div>
      <div className="ins-card ins-rise" style={{ '--i': 6 }}>
        <h2 className="ins-h">
          {info.label} by {noun.one}{national != null ? `, against national ${fmtRate(national)}` : ', lowest first'}
          <span className="ins-h-r">{compared.length + low.length} {compared.length + low.length === 1 ? noun.one : noun.many}</span>
        </h2>
        <div className="ins-rows" role="group" aria-label={`${info.label} by ${noun.one}`}>
          {[...compared, ...low.map((r) => ({ ...r, rate: r.measures[measure].rate, gap: null, small: true }))].map((row, n) => {
            const gap = fmtGap(row.gap)
            const pickable = Boolean(row.gaps_key)
            return (
              <button key={row.name} type="button" className="ins-gap" disabled={!pickable} style={{ '--n': n }}
                title={pickable ? `Look at ${row.name}: Why not done` : undefined}
                onClick={() => onPick({ lens: data.breakdown, key: row.gaps_key })}>
                <span dir="auto">{row.name}{row.small && <span className="ins-tag" title={`Fewer than ${data.low_sample_threshold} DT-done villages, so not ranked against national`}>Small sample</span>}</span>
                <span className="ins-gt">
                  <i style={{ width: `${Math.max(0, Math.min(100, row.rate ?? 0))}%` }} />
                  {national != null && <u style={{ left: `${national}%` }} />}
                </span>
                <b className="num">{fmtRate(row.rate)}</b>
                {national != null && !row.small
                  ? <span className={`ins-pill ${gap.tone === 'worse' ? 'is-bad' : 'is-ok'}`}>{gap.text}</span>
                  : <span />}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
