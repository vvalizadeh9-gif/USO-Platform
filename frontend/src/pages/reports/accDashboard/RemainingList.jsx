import { ChevronIcon } from '../../drivetest/dashboard/icons'
import { fmt, pct, rowColor } from './model'

/** Where the remaining is: a Waiting group and a Rejected group with their
 * sub-rows. Group rows and sub-rows use separate bar scales. A row click
 * selects it (the age chart follows); › opens the details panel. */
export default function RemainingList({ rows, unit, selected, onSelect, onOpen, todayOnly, title = 'Where the remaining is', byCategory = false }) {
  const total = rows.filter((r) => r.level === 'grp').reduce((s, r) => s + r[unit], 0)
  const maxGrp = Math.max(1, ...rows.filter((r) => r.level === 'grp').map((r) => r[unit]))
  const maxSub = Math.max(1, ...rows.filter((r) => r.level === 'sub').map((r) => r[unit]))
  return (
    <section className="card">
      <div className="ch"><h2>{title}</h2>{todayOnly && <span className="today-only">today only</span>}</div>
      <div className="pl">
        {rows.map((r, i) => {
          const on = selected?.key === r.key
          const inGroup = selected?.level === 'grp' && selected.group === r.group
          const color = rowColor(r.key)
          const cls = [r.level, i > 0 && r.level === 'grp' && 'grp-b', on && 'on', selected && !on && !inGroup && 'dim'].filter(Boolean).join(' ')
          return (
            <div key={r.key} className={`prow ${cls}`} style={{ '--c': color, '--i': i }}>
              <button className="psel" aria-pressed={on} onClick={() => !byCategory && onSelect(on ? null : r)}
                aria-label={`${r.label}: ${fmt(r[unit])} ${unit}.${byCategory ? '' : ' Filter the age chart'}`}>
                <span className="pn"><i style={{ background: color }} />{r.label}</span>
                <span className="tr2"><u style={{ background: color, width: `${(r[unit] / (r.level === 'grp' ? maxGrp : maxSub)) * 100}%` }} /></span>
                <b>{fmt(r[unit])}</b>
                <em>{pct(r[unit], total)}</em>
              </button>
              {!(byCategory && r.level === 'sub') && <button className="pgo" aria-label={`${r.label}: show details`} onClick={(e) => onOpen(r, e.currentTarget)}><ChevronIcon /></button>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
