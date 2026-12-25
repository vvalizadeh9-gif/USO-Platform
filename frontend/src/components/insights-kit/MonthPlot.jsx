import { useTip } from './tip'

/**
 * Columns side by side with one drawing behind their numbers.
 *
 * A column keeps its place when the year changes, so its bars go from the old
 * length to the new one; the lines are drawn anew.
 *
 * @param {{ columns: { key: string, short: string, label: string, future?: boolean,
 *   tip: import('./tip').TipContent, marks: React.ReactNode }[], focus: number,
 *   onPick: (i: number) => void, kind: 'blocks' | 'totals', children?: React.ReactNode }} props
 *   children: the lines, as SVG in a drawing one unit wide per column and 100 high.
 */
export default function MonthPlot({ columns, focus, onPick, kind, children }) {
  const tipOf = useTip()
  return (
    <div className={`ik-plot is-${kind}${columns.length < 6 ? ' is-few' : ''}`}>
      <div className="ik-cols">
        {columns.map((column, i) => (
          <button key={i} type="button" className={`ik-col${column.future ? ' is-future' : ''}`} data-month={i}
            aria-pressed={i === focus} aria-label={column.label} onClick={() => onPick(i)} {...tipOf(column.tip)}>
            <span className="ik-marks">{column.marks}</span>
            <span className="ik-mon">{column.short}</span>
          </button>
        ))}
        {children && (
          <svg key={columns.map((column) => column.label).join()} className="ik-draw" viewBox={`0 0 ${columns.length} 100`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
            {children}
          </svg>
        )}
      </div>
    </div>
  )
}

/** A box standing at `bottom` percent. */
export function Box({ mark, bottom = 0, height, children }) {
  return <i className={`is-${mark}`} style={{ bottom: `${bottom}%`, height: `${height}%` }}>{children}</i>
}
