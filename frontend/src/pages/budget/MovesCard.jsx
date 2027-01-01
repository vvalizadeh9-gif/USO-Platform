import { useState } from 'react'
import InsightsCard from '../../components/insights-kit/InsightsCard'
import { useTip } from '../../components/insights-kit/tip'
import { BACK, INK, NEXT, SEEN, inT, sumOf } from './model'
import { Column, Plot } from './plot'
import { pressable } from './pressable'


/** One year after the other: it fills up, what does not fit moves on, and the
 * next year receives it. The times of one year, in ms. */
const YEAR = 260, GHOST = 260, LEAVE = 400, ARRIVE = 700
const TEN = 10000
/** On the last year a move has no column to go to, so only the ghost shows it. */
const movesOf = (rows) => rows.flatMap((r, i) => [
  rows[i + 1] && r.next >= SEEN && { from: i, to: i + 1, amount: r.next },
  rows[i - 1] && r.sent_back >= SEEN && { from: i, to: i - 1, amount: r.sent_back },
]).filter(Boolean)
const OWN = 'var(--uep-ik-air)'
const KEYS = [['line', INK, 'Allocated budget'], ['fill', OWN, 'Own sites'], ['fill', NEXT, 'From the year before'], ['fill', BACK, 'From the year after'], ['ghost', undefined, 'Did not fit']]
const tipOf = (r) => ({ title: String(r.year), rows: [
  { label: 'Allocated budget', value: inT(r.budget) },
  { label: 'Own sites', value: inT(r.own - r.came_used) },
  { label: `From ${r.year - 1}`, value: inT(r.came_in) },
  { label: `From ${r.year + 1}`, value: inT(r.took_back) },
  { label: `To ${r.year + 1}`, value: inT(r.next) },
  { label: `Back to ${r.year - 1}`, value: inT(r.sent_back) },
] })

/** One year: its own sites, then what came in, up to the budget line; above it, what did not fit. */
function YearColumn({ r, i, x, left, slot, bar, base, h, y, on, onYear, tip }) {
  const out = r.next + r.sent_back, mid = x + bar / 2
  const own = y(r.own - r.came_used), came = y(r.own), took = y(r.own + r.took_back)
  const alone = r.came_used < SEEN && r.took_back < SEEN
  return (
    <g className={`bu-moved ${on ? 'is-on' : ''}`} style={{ '--t': `${i * YEAR}ms` }}
      {...pressable(on, `${r.year}, allocated budget ${inT(r.budget)}, moved out ${inT(out)}, moved in ${inT(r.came_in + r.took_back)} trillion rial`, () => onYear(r.year))}
      {...tip(tipOf(r))}>
      <rect className="bu-lane" x={left} y={0} width={slot - 2} height={h} rx={10} />
      <g className="mv-own"><Column x={x} y={own} w={bar} h={base - own} r={alone ? 5 : 1} color={OWN} /></g>
      {r.came_used >= SEEN && <g className="mv-in" style={{ '--t': `${(i - 1) * YEAR + ARRIVE}ms` }}><Column x={x} y={came} w={bar} h={own - came - 2} r={r.took_back >= SEEN ? 1 : 5} color={NEXT} /></g>}
      {r.took_back >= SEEN && <g className="mv-in" style={{ '--t': `${(i + 1) * YEAR + ARRIVE}ms` }}><Column x={x} y={took} w={bar} h={came - took - 2} color={BACK} /></g>}
      {out >= SEEN && (
        <g className="mv-out" style={{ '--t': `${i * YEAR + GHOST}ms` }}>
          <rect className="bu-ghost" x={x + 1} y={y(r.used + out)} width={bar - 2} height={Math.max(1, y(r.used) - y(r.used + out) - 3)} rx={5} />
          <text className="bu-num" x={mid} y={y(r.used + out) - 7} textAnchor="middle">{inT(out)}</text>
        </g>
      )}
      <line className="bu-budget" x1={x - 6} x2={x + bar + 6} y1={y(r.budget)} y2={y(r.budget)} />
      <text className="bu-sub" x={mid} y={h - 27} textAnchor="middle">{r.year}</text>
      <text className="bu-num" x={mid} y={h - 6} textAnchor="middle">{inT(r.budget)}</text>
    </g>
  )
}

/** The band from one year's ghost to the place it takes in the other year. */
function Flow({ move, rows, year, played, xOf, bar, y }) {
  const a = rows[move.from], b = rows[move.to], next = move.to > move.from
  const t0 = a.used + move.amount + (next ? a.sent_back : 0), t1 = next ? b.own : b.used
  const x0 = xOf(move.from) + (next ? bar : 0), x1 = xOf(move.to) + (next ? 0 : bar), c = (x0 + x1) / 2
  // Not all that came in may fit: the band ends as thick as what was used of it.
  const thick = next ? Math.min(move.amount, b.came_used) : move.amount
  const on = a.year === year || b.year === year, mid = (t) => y(t - move.amount / 2)
  const wait = { '--t': `${move.from * YEAR + LEAVE}ms` }
  return (
    <g>
      <path className={`bu-flow mv-flow ${next ? '' : 'is-back'} ${on ? 'is-on' : ''}`} style={wait} fill={next ? NEXT : BACK} d={`M${x0},${y(t0)}C${c},${y(t0)} ${c},${y(t1)} ${x1},${y(t1)}V${y(t1 - thick)}C${c},${y(t1 - thick)} ${c},${y(t0 - move.amount)} ${x0},${y(t0 - move.amount)}Z`} />
      {on && <path key={year} className="mv-light" style={{ animationDelay: `${played === year ? move.from * YEAR + LEAVE + 350 : 150}ms` }} pathLength="100" strokeWidth={Math.max(3, Math.min(10, y(0) - y(move.amount) - 4))} d={`M${x0},${mid(t0)}C${c},${mid(t0)} ${c},${y(t1 - thick / 2)} ${x1},${y(t1 - thick / 2)}`} />}
    </g>
  )
}

/** Each column fills up to the budget line of its year; what does not fit flows to the year beside it. */
export default function MovesCard({ rows, year, onYear }) {
  const [round, setRound] = useState(0), [played, setPlayed] = useState(year)
  const choose = (next) => { setPlayed(null); onYear(next) }
  const tip = useTip()
  const top = Math.max(TEN, Math.ceil(Math.max(...rows.map((r) => Math.max(r.budget, r.used + r.next + r.sent_back))) / TEN) * TEN)
  const marks = Array.from({ length: top / TEN + 1 }, (_, i) => i * TEN)
  return (
    <InsightsCard area="years" title={`${inT(sumOf(rows, 'next'))} T moved to the next year, ${inT(sumOf(rows, 'sent_back'))} T went back a year`}
      tools={<button type="button" className="mv-again" onClick={() => { setPlayed(year); setRound(round + 1) }}>Play again</button>}>
      <Plot label="Budget use of each year and the amounts that moved between years">{(w, h) => {
        const left = 72, slot = (w - left) / rows.length, bar = Math.min(58, slot * 0.52), base = h - 48
        const y = (v) => 22 + (base - 22) * (1 - v / top), xOf = (i) => left + slot * i + (slot - bar) / 2
        return (
          <g key={round} className="mv-play">
            {marks.map((v) => <g key={v} className="bu-grid"><line x1={left} x2={w} y1={y(v)} y2={y(v)} /><text x={left - 8} y={y(v) + 5} textAnchor="end">{v / 1000}</text></g>)}
            <text className="bu-sub" x={0} y={h - 27}>Year</text><text className="bu-num" x={0} y={h - 6}>Allocated</text>
            {rows.map((r, i) => <YearColumn key={r.year} {...{ r, i, slot, bar, base, h, y, onYear: choose, tip }} x={xOf(i)} left={left + slot * i + 1} on={r.year === year} />)}
            {movesOf(rows).map((move) => <Flow key={`${move.from}-${move.to}`} {...{ move, rows, year, played, xOf, bar, y }} />)}
          </g>
        )
      }}</Plot>
      <p className="bu-foot is-legend">{KEYS.map(([look, color, name]) => <span key={name}><i className={`bu-key is-${look}`} style={color && { '--k': color }} />{name}</span>)}</p>
    </InsightsCard>
  )
}
