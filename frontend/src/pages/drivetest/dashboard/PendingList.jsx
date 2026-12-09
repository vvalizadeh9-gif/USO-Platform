import { ChevronIcon } from './icons'
import { STATES, fmt, pct, val } from './model'

/** Where the pending is: Not started, Ongoing, then Problematic with every
 * problem category under it, largest first. A row click selects it (the
 * waiting chart follows); the › button opens the details panel. */
export default function PendingList({ pending, unit, selected, onSelect, onOpen, todayOnly }) {
  const rows = pendingRows(pending, unit)
  const total = rows.slice(0, 3).reduce((s, r) => s + r.n, 0)
  const maxState = Math.max(1, ...rows.filter((r) => r.kind === 'state').map((r) => r.n))
  const maxCat = Math.max(1, ...rows.filter((r) => r.kind === 'category').map((r) => r.n))
  return (
    <section className="card">
      <div className="ch"><h2>Where the pending is</h2>{todayOnly && <span className="today-only">today only</span>}</div>
      <div className="pl">
        {rows.map((r) => {
          const on = selected?.kind === r.kind && selected?.value === r.value
          const inGroup = selected?.kind === 'state' && selected.value === 'pr' && r.kind === 'category'
          const cls = [r.cls, on && 'on', selected && !on && !inGroup && 'dim'].filter(Boolean).join(' ')
          const max = r.kind === 'category' ? maxCat : maxState
          return (
            <div key={`${r.kind}:${r.value}`} className={`prow ${cls}`} style={{ '--c': r.color }}>
              <button className="psel" aria-pressed={on} onClick={() => onSelect(on ? null : { kind: r.kind, value: r.value, label: r.label })}
                aria-label={`${r.label}: ${fmt(r.n)} ${unit}. Filter the waiting chart`}>
                <span className="pn"><i style={{ background: r.color }} />{r.label}</span>
                <span className="tr2"><u style={{ background: r.color, width: `${(r.n / max) * 100}%` }} /></span>
                <b>{fmt(r.n)}</b>
                <em>{pct(r.n, total)}</em>
              </button>
              <button className="pgo" aria-label={`${r.label}: show details`} onClick={(e) => onOpen(r, e.currentTarget)}><ChevronIcon /></button>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function pendingRows(pending, unit) {
  const state = (key, cls = '') => ({
    kind: 'state', value: key, label: STATES[key].label, color: STATES[key].color, cls, n: val(pending.states[key], unit),
  })
  const cats = pending.categories
    .map((c) => ({ kind: 'category', value: c.name, label: c.name, color: 'var(--pr)', cls: 'sub', n: c[unit] }))
    .sort((a, b) => b.n - a.n)
  return [state('ns'), state('og'), state('pr', 'grp'), ...cats]
}
