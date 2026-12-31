import { Link } from 'react-router-dom'
import AppGlyph from '../../components/AppGlyph'
import { APPS } from '../../shell/appRegistry'
import { AREA_MEASURES, fmtCount, fmtRate } from '../insights/shared/model'
import { formatNumber } from '../../lib/numbers'

/** The four village counts the region landing shows, in the Area tab's order. */
export const REGION_MEASURES = AREA_MEASURES.filter((m) => ['onair', 'dt', 'ict', 'cra'].includes(m.key))

const INSIGHTS = APPS.find((a) => a.id === 'insights')

/** Roles Performance › My area, opened on one measure. The server confines a
 * Regional manager to their own region, so the link needs no scope of its own. */
// eslint-disable-next-line react-refresh/only-export-components -- tested on its own
export const areaLink = (measure) => `/reports/status?tab=national&measure=${encodeURIComponent(measure)}`

/** How far the region is from the country, in words: whole points. */
// eslint-disable-next-line react-refresh/only-export-components -- tested on its own
export function gapText(gap) {
  const n = Math.abs(gap)
  if (n === 0) return 'Same as the country'
  return `${n} ${n === 1 ? 'point' : 'points'} ${gap < 0 ? 'behind' : 'ahead of'} the country`
}

/** The measures with their gap, the furthest behind first. An approval is
 * counted out of the drive-tested villages, the others out of all of them. */
// eslint-disable-next-line react-refresh/only-export-components -- tested on its own
export const regionRows = ({ totals, national }) => REGION_MEASURES.map((m) => {
  const { count, rate } = totals[m.key], approval = m.key === 'ict' || m.key === 'cra'
  return { key: m.key, label: m.label, count, rate, gap: Math.round(rate || 0) - Math.round(national[m.key] || 0),
    of: approval ? totals.dt.count : totals.villages, what: approval ? 'tested villages' : 'villages' }
}).sort((a, b) => a.gap - b.gap)

/**
 * The Regional manager's landing (UEP role access §5a): their region today, as
 * Roles Performance › My area counts it -- the same GET /kpi/area, no new
 * calculation. Each row opens that tab on its measure. Drawn as one of Home's
 * work cards.
 */
export default function RegionSummary({ data }) {
  return (
    <section className="uh-work" aria-labelledby="home-region">
      <div className="uh-title">
        <h2 id="home-region" className="uh-heading">Your region</h2>
      </div>
      <article className="uh-card uh-work-card" aria-labelledby="home-region-card" data-card="region" style={{ '--rows': REGION_MEASURES.length }}>
        <header className="uh-card-head">
          <AppGlyph app={INSIGHTS} />
          <div>
            <h3 id="home-region-card">{data.scope.label}</h3>
            <p>{formatNumber(data.totals.villages)} villages</p>
          </div>
        </header>
        {regionRows(data).map((r) => (
          <Link key={r.key} className="uh-row uh-gap" to={areaLink(r.key)} data-measure={r.key}>
            <b className="uh-rate">{fmtRate(r.rate)}</b>
            <span className="uh-row-text">
              <b>{r.label}</b>
              <small className={r.gap < 0 ? 'is-behind' : undefined}>{gapText(r.gap)}</small>
            </span>
            <small>{fmtCount(r.count)} of {fmtCount(r.of)} {r.what}</small>
          </Link>
        ))}
      </article>
    </section>
  )
}
