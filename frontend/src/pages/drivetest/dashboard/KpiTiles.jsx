import StatTile from '../../../components/StatTile'
import { fmt, pct } from './model'

/** Five stat tiles. Each is a button that opens the details panel. */
export default function KpiTiles({ totals, todayOnly, onOpen }) {
  const t = totals
  // The split is always today's, so its share is of today's pending.
  const sum = (u) => t.not_started[u] + t.ongoing[u] + t.problematic[u]
  const nowPending = { sites: sum('sites'), villages: sum('villages') }
  const tiles = [
    { key: 'onair', label: 'On air', color: 'var(--air)', c: t.on_air },
    { key: 'dtdone', label: 'DT done', color: 'var(--done)', c: t.dt_done, share: [t.dt_done, t.on_air, 'of on air'] },
    { key: 'pending', label: 'Pending', color: 'var(--pending)', c: t.pending, share: [t.pending, t.on_air, 'of on air'] },
    { key: 'ongoing', label: 'Ongoing', color: 'var(--og)', c: t.ongoing, share: [t.ongoing, nowPending, 'of pending'], today: todayOnly },
    { key: 'problematic', label: 'Problematic', color: 'var(--pr)', c: t.problematic, share: [t.problematic, nowPending, 'of pending'], today: todayOnly },
  ]
  return (
    <section className="kp" aria-label="Totals">
      {tiles.map((x, i) => (
        <StatTile
          key={x.key}
          style={{ '--i': i }}
          dot={x.color}
          label={<>{x.label}{x.today && <span className="today-only">today</span>}</>}
          value={Math.round(x.c.sites || 0)}
          sub={<><strong>{fmt(x.c.villages)}</strong> villages</>}
          side={x.share && { value: pct(x.share[0].sites, x.share[1].sites), caption: x.share[2] }}
          bar={x.share ? (x.share[1].sites ? x.share[0].sites / x.share[1].sites : 0) : 1}
          onClick={(e) => onOpen(x.key, e.currentTarget)}
          aria-label={`${x.label}: ${fmt(x.c.sites)} sites. Show details`}
        />
      ))}
    </section>
  )
}
