import CountUp from '../insights/CountUp'
import StatusIcon from './StatusIcon'

/** A share of 100 as a line with a head. `lit` is one stretch of the filled
 * part, in percent of it: the part that is pointed at beside it. */
function ShareLine({ percent, lit }) {
  const move = { transform: `translateX(${percent - 100}%)` }
  return (
    <span className={`ik-share${lit ? ' is-lit' : ''}`} aria-hidden="true">
      <span className="ik-share-rail"><i style={move} /></span>
      <span className="ik-share-part" style={lit && { left: `${(lit[0] * percent) / 100}%`, right: `${100 - (lit[1] * percent) / 100}%` }} />
      <span className="ik-share-head"><span style={move}><i /></span></span>
    </span>
  )
}

/**
 * One total (UEP-75): its icon, name and number, the second unit and the
 * percentage below, and the share as a line. The whole card opens the details.
 *
 * @param {{ tone: string, icon: string, name: string, value: number, unit: string, second: import('react').ReactNode,
 *   percent?: number | null, quiet?: boolean, line?: boolean, label: string, sign?: string, lit?: [number, number] | null }} props
 *   percent: null for a total that is a share of nothing; line: false leaves the
 *   line's place empty. quiet: the percentage is only in the line, not written. second: the other
 *   unit, written out. sign: = or + before a part of a sum.
 */
export default function TotalCard({ tone, icon, name, value, unit, second, percent, quiet = false, line = true, label, sign, lit, thin = false, className = '', ...rest }) {
  return (
    <button type="button" className={`ik-total ik-tone-${tone} ${className}`.trim()} aria-label={label} {...rest}>
      {sign && <span className="ik-sign" aria-hidden="true">{sign}</span>}
      <span className="ik-total-top">
        <span className="ik-tile"><StatusIcon name={icon} /></span>
        <span>
          <span className="ik-total-name">{name}</span>
          <span className="ik-total-value"><CountUp value={value} /> {thin ? percent != null && !quiet && <b>{percent}%</b> : unit}</span>
        </span>
      </span>
      {!thin && (
        <>
          <span className="ik-total-second">{second}{percent != null && !quiet && <b>{percent}%</b>}</span>
          {line ? <ShareLine percent={percent ?? 100} lit={lit} /> : <span className="ik-share" />}
        </>
      )}
    </button>
  )
}
