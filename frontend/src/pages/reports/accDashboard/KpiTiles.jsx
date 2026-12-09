import { ChevronIcon } from '../../drivetest/dashboard/icons'
import { useTween } from '../../drivetest/dashboard/hooks'
import { fmt, pct, streamOf } from './model'

const other = (unit) => (unit === 'villages' ? 'sites' : 'villages')

/** Five equal tiles for one stream. Each is a button that opens the panel;
 * the approved tile is the highlighted one (green is only for approved). */
export default function KpiTiles({ totals, stream, unit, isContractor, onOpen }) {
  const t = totals.streams[stream]
  const s = streamOf(stream)
  const tiles = [
    { key: 'dtdone', label: isContractor ? 'In acceptance' : 'Drive test done', color: 'var(--done)', c: t.dt_done, share: [totals.on_air, 'of on air'] },
    { key: 'approved', label: s.approved, color: 'var(--ok)', c: t.approved, share: [t.dt_done, 'of DT done'], hi: true },
    { key: 'remaining', label: 'Remaining', color: 'var(--pending)', c: t.remaining, share: [t.dt_done, 'of DT done'] },
    { key: 'waiting', label: s.waiting, color: 'var(--og)', c: t.waiting, share: [t.remaining, 'of remaining'] },
    { key: 'rejected', label: s.rejected, color: 'var(--pr)', c: t.rejected, share: [t.remaining, 'of remaining'] },
  ]
  const counted = useTween(tiles.map((x) => x.c[unit]), 650)
  return (
    <section className="kp" aria-label="Totals" key={stream}>
      {tiles.map((x, i) => {
        const share = x.share[0][unit] ? x.c[unit] / x.share[0][unit] : 0
        return (
          <button key={x.key} className={`k ${x.hi ? 'hi' : ''}`} style={{ '--kc': x.color, '--i': i }}
            data-testid={`tile-${x.key}`} onClick={(e) => onOpen(x.key, e.currentTarget)}
            aria-label={`${x.label}: ${fmt(x.c[unit])} ${unit}. Show details`}>
            <span className="kt"><i />{x.label}<ChevronIcon /></span>
            <b className="big">{fmt(counted[i])}</b>
            <span className="kp2"><b>{pct(x.c[unit], x.share[0][unit])}</b><small>{x.share[1]}</small></span>
            <span className="kv"><strong>{fmt(x.c[other(unit)])}</strong> {other(unit)}</span>
            <span className="km" aria-hidden="true"><u style={{ width: `${Math.min(100, share * 100)}%` }} /></span>
          </button>
        )
      })}
    </section>
  )
}
