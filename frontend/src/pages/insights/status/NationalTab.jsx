// Against national (the old Area tab): every member of one breakdown ranked
// on one measure, highest first, each with its gap to the national rate. A
// member sets the page's scope and switches to Why not done.
import { useSearchParams } from 'react-router-dom'
import { SegmentedControl } from '../../../components/ui'
import { useInsights } from '../../../components/insights/useInsights'
import { RpCard } from '../shared/parts'
import { AREA_MEASURES, BREAKDOWNS, fmtGap, fmtRate, rankRows } from '../shared/model'
import { nationalQuery } from './model'

const NATIONAL_MEASURES = AREA_MEASURES.map((m) => (m.key === 'full' ? { ...m, label: 'Fully accepted' } : m))
const ORDER = ['onair', 'dt', 'ict', 'cra', 'full']
/** "12 of 40 villages": the count behind a rate, and what it was divided by. */
function outOf(row, measure) {
  const m = row.measures?.[measure]
  if (!m || !m.rate) return ''
  return `${m.count.toLocaleString('en-US')} of ${Math.round((m.count * 100) / m.rate).toLocaleString('en-US')} villages`
}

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
        <h2 className="ins-h">Compare</h2>
        <p className="ins-note">Pick what to compare and on which measure. Every member is ranked highest first against the national rate.</p>
        <span className="ins-label">Compare</span>
        <SegmentedControl label="Compare" value={data.breakdown}
          options={data.breakdowns.map((key) => ({ key, label: BREAKDOWNS[key].label }))}
          onChange={(key) => set('breakdown', key)} />
        <span className="ins-label">on</span>
        <SegmentedControl label="Measure" value={measure}
          options={measures.map((m) => ({ key: m.key, label: m.label }))}
          onChange={(key) => set('measure', key)} />
      </div>
      <div className="ins-card ins-rise" style={{ '--i': 6 }}>
        <h2 className="ins-h">
          {info.label} by {noun.one}{national != null ? `, against national ${fmtRate(national)}` : ', highest first'}
          <span className="ins-h-r">{compared.length + low.length} {compared.length + low.length === 1 ? noun.one : noun.many}</span>
        </h2>
        {national != null && (
          <p className="ins-top" role="status">
            <span>National</span><b className="num">{fmtRate(national)}</b>
            <span>{compared.filter((r) => r.gap > 0).length} above · {compared.filter((r) => r.gap < 0).length} below</span>
          </p>
        )}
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
                <b className="num">{fmtRate(row.rate)}<small className="ins-muted"> {outOf(row, measure)}</small></b>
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
