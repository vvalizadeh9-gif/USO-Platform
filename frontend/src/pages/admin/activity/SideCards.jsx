import { useState } from 'react'
import { useInsights } from '../../../components/insights/useInsights'
import Glyph from '../../../components/insights-kit/Glyph'
import { fmtCount } from '../../../components/insights-kit/format'
import { longDay, shamsiDayMonth } from '../../../lib/dayWords'
import { dayToIso, isoToDay } from '../../../lib/shamsi'
import { isQuiet, ordered, roleText, sinceText } from './model'

/** How many lines at once; the server sends the newest 200. */
const PAGE = 30

/** Nobody is chosen: how many used UEP, and whom to call. */
export function QuietCard({ people, days, quiet, onPick }) {
  const list = ordered(people, 'quiet').filter((row) => isQuiet(row, quiet))
  return (
    <section className="ik-card ax-list us-side" aria-label="Quiet people">
      <header><div><h2>{people.filter((row) => row.used).length} of {people.length} people used UEP</h2><p>in these {days} days</p></div></header>
      <h3>Not in UEP for {quiet} days or more<small>{list.length}</small></h3>
      <div className="ax-scroll" tabIndex={0} role="group" aria-label="Quiet people, scrolls">
        <ul>
          {list.map((row) => (
            <li key={row.user_id}>
              <button type="button" className="ax-entry" onClick={() => onPick(row)}><i /><span><b dir="auto">{row.name}</b><small>{roleText(row)}</small></span><time>{sinceText(row)}</time></button>
            </li>
          ))}
        </ul>
        {!list.length && <p className="ax-none">Everybody was in UEP this week.</p>}
      </div>
      <p className="us-say">Ask before you judge. It can be leave or field work, and reading a page is not recorded.</p>
    </section>
  )
}

/** What one person did, in all the days or on one. */
export function PersonCard({ row, days, day, onClose, onAll }) {
  const [shown, setShown] = useState(PAGE)
  const one = day !== null
  const { data, error, retry } = useInsights('/admin/activity/feed', {
    user_id: row.user_id, from: dayToIso(one ? day : days[0]), to: dayToIso(one ? day : days.at(-1)),
  })
  return (
    <section className="ik-card ax-list us-side" aria-label={row.name}>
      <header>
        <div><h2 dir="auto">{row.name}</h2><p>{roleText(row)}, last in UEP {sinceText(row)}</p></div>
        <button type="button" className="ik-icon-button" aria-label="Close" title="Close" onClick={onClose}><Glyph name="close" size={16} /></button>
      </header>
      {one && <button type="button" className="ik-chip" aria-label={`${longDay(day)}. Show all days`} title="Show all days" onClick={onAll}><span>{longDay(day)}, {shamsiDayMonth(day)}</span><Glyph name="close" size={14} /></button>}
      {error && !data && <p className="ax-none" role="alert">This did not load. <button type="button" className="act-again" onClick={retry}>Try again</button></p>}
      {!error && !data && <p className="ax-none" role="status">Loading…</p>}
      {data && (
        <>
          <p className="us-sum">
            {!one && <span><b>{row.used}</b> of {days.length} days</span>}
            <span><b>{fmtCount(data.total)}</b> action{data.total === 1 ? '' : 's'}</span>
            {one && data.came && <span>came at <b>{data.came}</b></span>}
          </p>
          {data.total > 0 && <Kinds kinds={data.kinds} />}
          <div className="ax-scroll" tabIndex={0} role="group" aria-label="Actions, scrolls">
            <Actions items={data.items.slice(0, shown)} named={!one} />
            {!data.items.length && <p className="ax-none">{one ? (data.came ? 'Signed in, and changed nothing.' : 'Not in UEP on this day.') : 'Nothing in these days.'}</p>}
            {data.items.length > shown
              ? <button type="button" className="ik-second-button" onClick={() => setShown(shown + PAGE)}>Show more</button>
              : data.total > data.items.length && <p className="ax-none">The latest {data.items.length} are shown. Choose a day to see the rest.</p>}
          </div>
        </>
      )}
    </section>
  )
}

/** How much of each kind of work; what there is none of stays, as a zero. */
function Kinds({ kinds }) {
  const shown = kinds.filter(({ key, count }) => count || key !== 'other')
  const most = Math.max(1, ...shown.map(({ count }) => count))
  return (
    <div className="us-kinds">
      {shown.map(({ key, name, count }) => <p key={key}><span>{name}</span><u aria-hidden="true"><i style={{ width: `${(count / most) * 100}%` }} /></u><b>{fmtCount(count)}</b></p>)}
    </div>
  )
}

function Actions({ items, named }) {
  return items.map((item, i) => {
    const day = isoToDay(item.day)
    return (
      <div key={item.id}>
        {named && items[i - 1]?.day !== item.day && <h3>{longDay(day)}<small>{shamsiDayMonth(day)}</small></h3>}
        <p className="us-act"><span>{item.action}{item.record && <small><bdi>{item.record}</bdi></small>}</span><time>{item.time}</time></p>
      </div>
    )
  })
}
