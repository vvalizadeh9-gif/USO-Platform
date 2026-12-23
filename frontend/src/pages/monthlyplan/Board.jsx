import { useState } from 'react'
import CountUp from '../../components/work-kit/CountUp'
import { STREAMS } from './streams'

/** One sum as a bar made of its people; the one under the pointer stands out. */
function Pieces({ side, rows, of, top, lit, onLight }) {
  return (
    <span className={`pb-pieces is-${side}`} aria-hidden="true">
      {rows.map((r) => <i key={r.id} className={lit?.startsWith(side) && lit !== `${side}${r.id}` ? 'is-dim' : undefined} style={{ width: `${(of(r) / top) * 100}%` }} onPointerEnter={() => onLight(`${side}${r.id}`)} onPointerLeave={() => onLight(null)} />)}
    </span>
  )
}

/**
 * Both PIPs on one board: a column for each stream, a sum over its people.
 * @param {{ groups: { side: string, title: string, note: string, rows: { id: string | number, name: string, small?: string }[] }[],
 *   of: (side: string, row: object, key: string) => number, cell: (side: string, row: object, key: string) => React.ReactNode,
 *   under: (side: string, row: object) => React.ReactNode, aside?: (side: string, key: string, sum: number) => React.ReactNode, scale?: (side: string, key: string) => number, foot?: React.ReactNode }} props
 *   scale: what a full sum bar stands for; without it, the larger of both sums.
 */
export default function Board({ groups, of, cell, under = () => null, aside, scale, foot }) {
  const [lit, setLit] = useState(null)
  const sum = (g, key) => g.rows.reduce((n, r) => n + of(g.side, r, key), 0)
  const top = Object.fromEntries(STREAMS.map((s) => [s.key, Math.max(1, ...groups.map((g) => sum(g, s.key)))]))
  return (
    <section className="ik-card pb-board" aria-label="Both PIPs">
      <div className="pb-scroll">
        <table>
          <colgroup><col className="pb-who" />{STREAMS.map((s) => <col key={s.key} />)}</colgroup>
          <thead><tr><td />{STREAMS.map((s) => <th key={s.key} scope="col">{s.name}<small>{s.unit}</small></th>)}</tr></thead>
          {groups.map((g, at) => (
            <tbody key={g.side} style={{ '--g': at }}>
              <tr className={`pb-sum is-${g.side}`}>
                <th scope="row"><h2>{g.title}</h2><small>{g.note}</small></th>
                {STREAMS.map((s) => (
                  <td key={s.key}>
                    <span className="pb-total"><b><CountUp value={sum(g, s.key)} /></b>{aside?.(g.side, s.key, sum(g, s.key))}</span>
                    <Pieces side={g.side} rows={g.rows} of={(r) => of(g.side, r, s.key)} top={scale ? scale(g.side, s.key) : top[s.key]} lit={lit} onLight={setLit} />
                  </td>
                ))}
              </tr>
              {g.rows.map((r, i) => [
                <tr key={r.id} className={`pb-row${lit === `${g.side}${r.id}` ? ' is-lit' : ''}`} style={{ '--i': i }} onPointerEnter={() => setLit(`${g.side}${r.id}`)} onPointerLeave={() => setLit(null)}>
                  <th scope="row"><bdi>{r.name}</bdi>{r.small && <small>{r.small}</small>}</th>
                  {STREAMS.map((s) => <td key={s.key}>{cell(g.side, r, s.key)}</td>)}
                </tr>,
                under(g.side, r),
              ])}
            </tbody>
          ))}
        </table>
      </div>
      {foot && <footer className="wk-foot">{foot}</footer>}
    </section>
  )
}
