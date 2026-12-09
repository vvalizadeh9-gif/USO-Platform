import { ChevronIcon } from './icons'
import { useTween } from './hooks'
import { fmt, pct } from './model'

/** Five compact tiles. Each is a button that opens the details panel. */
export default function KpiTiles({ totals, todayOnly, onOpen }) {
  const t = totals
  // The split is always today's, so its share is of today's pending.
  const sum = (u) => t.not_started[u] + t.ongoing[u] + t.problematic[u]
  const nowPending = { sites: sum('sites'), villages: sum('villages') }
  const tiles = [
    { key: 'onair', label: 'On air', color: 'var(--air)', c: t.on_air },
    { key: 'dtdone', label: 'DT done', color: 'var(--done)', c: t.dt_done, share: [t.dt_done, t.on_air, 'of on air'], hi: true },
    { key: 'pending', label: 'Pending', color: 'var(--pending)', c: t.pending, share: [t.pending, t.on_air, 'of on air'] },
    { key: 'ongoing', label: 'Ongoing', color: 'var(--og)', c: t.ongoing, share: [t.ongoing, nowPending, 'of pending'], today: todayOnly },
    { key: 'problematic', label: 'Problematic', color: 'var(--pr)', c: t.problematic, share: [t.problematic, nowPending, 'of pending'], today: todayOnly },
  ]
  const counted = useTween(tiles.map((x) => x.c.sites))
  return (
    <section className="kp" aria-label="Totals">
      {tiles.map((x, i) => (
        <button
          key={x.key}
          className={`k ${x.hi ? 'hi' : ''}`}
          style={{ '--kc': x.color }}
          onClick={(e) => onOpen(x.key, e.currentTarget)}
          aria-label={`${x.label}: ${fmt(x.c.sites)} sites. Show details`}
        >
          <span className="kt">
            <i />{x.label}{x.today && <span className="today-only">today</span>}<ChevronIcon />
          </span>
          <b className="big">{fmt(counted[i])}</b>
          {x.share && (
            <span className="kp2">
              <b>{pct(x.share[0].sites, x.share[1].sites)}</b>
              <small>{x.share[2]}</small>
            </span>
          )}
          <span className="kv"><strong>{fmt(x.c.villages)}</strong> villages</span>
        </button>
      ))}
    </section>
  )
}
