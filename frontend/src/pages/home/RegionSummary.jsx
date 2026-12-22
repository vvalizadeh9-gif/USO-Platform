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
        <span>Villages · today, as Roles performance counts them</span>
      </div>
      <article className="uh-card uh-work-card" aria-labelledby="home-region-card" data-card="region" style={{ '--rows': REGION_MEASURES.length }}>
        <header className="uh-card-head">
          <AppGlyph app={INSIGHTS} solid />
          <div>
            <h3 id="home-region-card">{data.scope.label}</h3>
            <p>All villages</p>
          </div>
          <span className="uh-count" data-testid="region-total">{formatNumber(data.totals.villages)}</span>
        </header>
        {REGION_MEASURES.map((m) => {
          const measure = data.totals[m.key]
          return (
            <Link key={m.key} className="uh-row" to={areaLink(m.key)} data-measure={m.key}>
              <span className="uh-row-text">
                <b>{m.label}</b>
                <small>{fmtRate(measure.rate)} of villages · national {fmtRate(data.national[m.key])}</small>
              </span>
              <span className="uh-count">{fmtCount(measure.count)}</span>
            </Link>
          )
        })}
      </article>
    </section>
  )
}
