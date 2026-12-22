import { fmtCount } from './format'

/**
 * One line each, largest first. A line is a button: it filters the card
 * beside it, and pressing it again clears that.
 *
 * @param {{ lines: { key: string, name: string, mark: string, n: number }[],
 *   selected: string | null, onSelect: (key: string) => void }} props
 */
export default function RankedLines({ lines, selected, onSelect }) {
  const most = Math.max(1, ...lines.map((line) => line.n))
  return (
    <div className="ik-lines" style={{ '--rows': lines.length }}>
      {lines.map((line) => (
        <button key={line.key} type="button" aria-pressed={line.key === selected} onClick={() => onSelect(line.key)}>
          <span title={line.name}>{line.name}</span>
          <u><i className={`is-${line.mark}`} style={{ width: `${(line.n / most) * 100}%` }} /></u>
          <b>{fmtCount(line.n)}</b>
        </button>
      ))}
    </div>
  )
}
