import StatTile from '../../../components/StatTile'
import { fmt, pct, streamOf } from './model'

const other = (unit) => (unit === 'villages' ? 'sites' : 'villages')

/** Five stat tiles for one stream. Each is a button that opens the panel;
 * approved is the same teal as done (UEP-50), not a highlighted tile. */
export default function KpiTiles({ totals, stream, unit, isContractor, onOpen }) {
  const t = totals.streams[stream]
  const s = streamOf(stream)
  const tiles = [
    { key: 'dtdone', label: isContractor ? 'In acceptance' : 'Drive test done', color: 'var(--done)', c: t.dt_done, share: [totals.on_air, 'of on air'] },
    { key: 'approved', label: s.approved, color: 'var(--ok)', c: t.approved, share: [t.dt_done, 'of DT done'] },
    { key: 'remaining', label: 'Remaining', color: 'var(--pending)', c: t.remaining, share: [t.dt_done, 'of DT done'] },
    { key: 'waiting', label: s.waiting, color: 'var(--og)', c: t.waiting, share: [t.remaining, 'of remaining'] },
    { key: 'rejected', label: s.rejected, color: 'var(--pr)', c: t.rejected, share: [t.remaining, 'of remaining'] },
  ]
  return (
    <section className="kp" aria-label="Totals" key={stream}>
      {tiles.map((x, i) => (
        <StatTile
          key={x.key}
          style={{ '--i': i }}
          dot={x.color}
          label={x.label}
          value={Math.round(x.c[unit] || 0)}
          sub={<><strong>{fmt(x.c[other(unit)])}</strong> {other(unit)}</>}
          side={{ value: pct(x.c[unit], x.share[0][unit]), caption: x.share[1] }}
          bar={x.share[0][unit] ? x.c[unit] / x.share[0][unit] : 0}
          data-testid={`tile-${x.key}`}
          onClick={(e) => onOpen(x.key, e.currentTarget)}
          aria-label={`${x.label}: ${fmt(x.c[unit])} ${unit}. Show details`}
        />
      ))}
    </section>
  )
}
