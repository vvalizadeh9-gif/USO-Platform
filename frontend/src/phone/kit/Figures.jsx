import { formatNumber } from '../../lib/numbers'
import Symbol, { Tile } from './Symbol'

/** A button where there is something to open, plain text where there is not. */
export function Press({ onPress, as: Plain = 'div', children, ...rest }) {
  return onPress ? <button type="button" onClick={onPress} {...rest}>{children}</button> : <Plain {...rest}>{children}</Plain>
}

/** @param {{ items: [word: string, tone: string, kind?: string][] }} props
 *   kind: 'is-tick' a standing line, 'is-thin' a thin one, 'is-open' a hatch */
export function Legend({ items }) {
  return (
    <p className="pn-legend">
      {items.map(([word, tone, kind = '']) => <span key={word}><i className={kind} style={{ background: kind === 'is-open' ? undefined : tone }} />{word}</span>)}
    </p>
  )
}

/** The head of a card; the arrow opens the list behind all of it. */
export function CardHead({ title, note, onOpen }) {
  return (
    <div className="pn-head">
      <h2>{title}{note && <small>{note}</small>}</h2>
      {onOpen && <button type="button" className="pn-round" onClick={onOpen} aria-label={`${title}, open the details`}><Symbol name="arrow" size={20} /></button>}
    </div>
  )
}

/**
 * @typedef {object} Line one row: name, bar, number
 * @property {string} key
 * @property {React.ReactNode} name
 * @property {number} n
 * @property {string} [note]    under the name
 * @property {{ n: number, tone: string }[]} [parts] of the bar; without them it is one piece of `tone`
 * @property {string} [tone]
 * @property {number} [of]      how long the whole bar is
 * @property {number} [goal]    where a standing line is
 * @property {number} [thin]    a thin bar under it
 * @property {string} [text]    instead of n
 * @property {string} [more]    a second number
 * @property {boolean} [isLate] the number in red
 * @property {boolean} [isMoreBad] the second number in red
 * @property {() => void} [onPress]
 * @property {string} [spoken]  the whole row, for a screen reader
 */
const partsOf = (row) => row.parts ?? [{ n: row.n, tone: row.tone ?? 'var(--uep-hm-good)' }]

function Bar({ row, max }) {
  const wide = (n) => `${Math.min(100, Math.max(0, (100 * n) / max))}%`
  return (
    <i aria-hidden="true">
      {partsOf(row).map((part, i) => part.n > 0 && <s key={i} style={{ width: wide(part.n), background: part.tone }} />)}
      {row.goal != null && <u style={{ left: wide(row.goal) }} />}
      {row.thin > 0 && <q style={{ width: wide(row.thin) }} />}
    </i>
  )
}

/** Name, bar, number: the one drawing for every list of numbers.
 * @param {{ rows: Line[], max?: number, isShort?: boolean, label?: string }} props isShort: the names are months or years */
export function Lines({ rows, max, isShort = false, label }) {
  const top = max ?? Math.max(1, ...rows.map((row) => row.of ?? row.n)), hasMore = rows.some((row) => row.more != null)
  return (
    <ol className={`pn-lines${isShort ? ' is-short' : ''}${hasMore ? ' has-more' : ''}`} aria-label={label}>
      {rows.map((row) => (
        <li key={row.key}>
          <Press onPress={row.onPress} aria-label={row.onPress && row.spoken}>
            <span>{row.name}{row.note && <small>{row.note}</small>}</span>
            <Bar row={row} max={top} />
            <b className={row.isLate ? 'pn-late' : undefined}>{row.text ?? formatNumber(row.n)}</b>
            {hasMore && <em className={row.isMoreBad ? 'pn-late' : undefined}>{row.more}</em>}
          </Press>
        </li>
      ))}
    </ol>
  )
}

/** One row per total: its icon, the number with its unit, and its share as a line.
 * @param {{ rows: { key: string, status?: string, tone: string, line: string, name: string, text: string, unit?: string, note?: string, share: number, isPart?: boolean, spoken?: string, onPress?: () => void }[] }} props
 *   tone: the tile's class; line: the colour of its line; share: 0 to 1. */
export function Totals({ rows }) {
  return (
    <ol className="pn-totals">
      {rows.map((row) => (
        <li key={row.key} className={row.isPart ? 'is-part' : undefined}>
          <Press onPress={row.onPress} aria-label={row.onPress && row.spoken}>
            <Tile status={row.status} tone={row.tone} />
            <span>{row.name}</span>{' '}
            <b>{row.text}{row.unit && <small> {row.unit}</small>}</b>{' '}
            <small>{row.note}</small>
            <i aria-hidden="true" style={{ '--n': Math.min(1, row.share || 0), '--tone': row.line }} />
          </Press>
        </li>
      ))}
    </ol>
  )
}
