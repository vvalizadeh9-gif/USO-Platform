import { Link } from 'react-router-dom'
import api from '../../api/client'
import { formatNumber } from '../../lib/numbers'
import { provinceName } from '../../lib/provinceNames'
import { allowedOf, isLate, problemOf } from '../dtapp/fixes/fixWords'
import { useLoad } from '../dtapp/useLoad'
import { plural } from '../dtapp/words'
import { allTickets } from './homeLogic'

const QUEUE = '/my-fix-queue'
const load = () => api.get('/hc/my/fixes/home').then((r) => r.data)
const keyNumbers = (t) => [
  ['Assigned in total', t.assigned], ['Resolved', t.resolved], ['Sent to others', t.sent_on], ['In your basket', t.basket],
  ['Late', t.late, t.late > 0], ['Days to fix, average', t.days_to_fix],
]

/** What a fix team's Home shows; read again with each new answer of the shell. */
// eslint-disable-next-line react-refresh/only-export-components
export const useTeamHome = (readAt) => useLoad(load, String(readAt ?? ''), { keep: true, memo: 'home:team' })

/** The team's numbers on the yellow, and the way to the Fix queue. */
export function TeamNumbers({ totals }) {
  return (
    <section className="uh-numbers uh-team-numbers" aria-label="Your numbers">
      <dl>
        {keyNumbers(totals).map(([label, value, hot]) => (
          <div key={label} data-hot={hot ? '' : undefined}><dd>{value == null ? '–' : formatNumber(value)}</dd><dt>{label}</dt></div>
        ))}
      </dl>
      <Link className="uh-main-btn" to={QUEUE}>Go to the fix queue</Link>
    </section>
  )
}

/** Days it waits, and the line of the days the team has. */
function Aging({ fix, scale }) {
  const share = (days) => `${Math.min(100, (days / scale) * 100)}%`
  const allowed = allowedOf(fix)
  return (
    <span className="uh-aging" data-late={isLate(fix) ? '' : undefined} aria-hidden="true">
      <i style={{ width: share(Math.max(fix.days_open, 0.3)) }} />
      {allowed && <u style={{ left: share(allowed) }} />}
    </span>
  )
}

function SiteRow({ fix, scale }) {
  return (
    <li>
      <Link to={`${QUEUE}?site=${fix.work_item_id}`}>
        <b>{fix.site_code}</b>
        <span>{provinceName(fix.province)}</span>
        <span className="uh-problem"><bdi title={problemOf(fix)}>{problemOf(fix)}</bdi></span>
        <Aging fix={fix} scale={scale} />
        <b className={isLate(fix) ? 'is-late' : undefined}>{plural(fix.days_open, 'day')}{isLate(fix) && <span className="sr-only">, late</span>}</b>
      </Link>
    </li>
  )
}

/** The ten sites that wait longest; the rest is in the Fix queue. A village
 * that waits in Acceptance is one line under them. */
export function TeamSites({ sites, total, home }) {
  const scale = Math.max(1, ...sites.flatMap((fix) => [fix.days_open, allowedOf(fix) ?? 0])) * 1.05
  const allowed = sites.length ? allowedOf(sites[0]) : null
  const villages = allTickets(home).find((t) => t.queue_key === 'case_team_basket' && t.count > 0)
  return (
    <section className="uh-work is-full" aria-labelledby="home-sites">
      <div className="uh-card uh-team">
        <header><h2 id="home-sites">Your sites, oldest first</h2>{allowed && <p>The line marks the {plural(allowed, 'day')} you have</p>}</header>
        {sites.length === 0 ? <p className="uh-team-none" data-testid="work-empty">Nothing is waiting on you.</p>
          : <ul>{sites.map((fix) => <SiteRow key={fix.id} fix={fix} scale={scale} />)}</ul>}
        {(total > sites.length || villages) && (
          <footer>
            {total > sites.length && <><span>{sites.length} of {formatNumber(total)} sites</span><Link className="uh-second-btn" to={QUEUE}>See all {formatNumber(total)} sites</Link></>}
            {villages && <Link className="uh-second-btn" to="/acceptance/basket">{plural(villages.count, 'village')} to recover in Acceptance</Link>}
          </footer>
        )}
      </div>
    </section>
  )
}
