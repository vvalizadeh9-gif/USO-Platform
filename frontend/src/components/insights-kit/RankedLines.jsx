import { Fragment } from 'react'
import { fmtCount } from './format'
import { useTip } from './tip'

/**
 * One line each, largest first. A line is a button: it filters the card
 * beside it, and pressing it again clears that.
 *
 * @param {{ lines: { key: string, name: string, mark: string, n: number, head?: string, opens?: boolean, tip?: import('./tip').TipContent }[],
 *   selected: string | null, onSelect: (key: string) => void }} props
 *   head: words over the line, where a new group starts.
 *   opens: this line opens something instead of being chosen.
 */
export default function RankedLines({ lines, selected, onSelect }) {
  const tipOf = useTip()
  const most = Math.max(1, ...lines.map((line) => line.n))
  return (
    <div className="ik-lines" style={{ '--rows': lines.length }}>
      {lines.map((line) => (
        <Fragment key={line.key}>
          {line.head && <small>{line.head}</small>}
          <button type="button" aria-pressed={line.opens ? undefined : line.key === selected} onClick={() => onSelect(line.key)} {...(line.tip && tipOf(line.tip))}>
            <span title={line.tip ? undefined : line.name}>{line.name}</span>
            <u><i className={`is-${line.mark}`} style={{ width: `${(line.n / most) * 100}%` }} /></u>
            <b>{fmtCount(line.n)}</b>
          </button>
        </Fragment>
      ))}
    </div>
  )
}
