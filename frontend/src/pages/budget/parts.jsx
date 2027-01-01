import CountUp from '../../components/insights/CountUp'
import StatusIcon from '../../components/insights-kit/StatusIcon'
import { inT, inT2 } from './model'

const OF_ACCEPTED = ['Depreciated', 'To depreciate']

/** One total card of the top row. `share` fills its bar, in percent. */
export function Total({ tone, icon, name, value, second, share, sign, className = '' }) {
  const move = { transform: `translateX(${Math.min(100, share) - 100}%)` }
  return (
    <div className={`ik-total ik-tone-${tone} ${className}`.trim()}>
      {sign && <span className="ik-sign" aria-hidden="true">{sign}</span>}
      <span className="ik-total-top">
        <span className="ik-tile"><StatusIcon name={icon} /></span>
        <span>
          <span className="ik-total-name">{name}</span>
          <span className="ik-total-value"><CountUp value={value} duration={900} format={inT} /> T</span>
        </span>
      </span>
      <span className="ik-total-second">{second}{icon !== 'remaining' && <b title={OF_ACCEPTED.includes(name) ? 'of accepted' : 'of allocated'}>{Math.round(share)}%</b>}</span>
      <span className="ik-share" aria-hidden="true">
        <span className="ik-share-rail"><i style={move} /></span>
        <span className="ik-share-head"><span style={move}><i /></span></span>
      </span>
    </div>
  )
}

/** One line of the account at the right. */
export const Line = ({ name, note, value, className }) => (
  <p className={className}><span>{name}{note && <small>{note}</small>}</span><b>{inT2(value)}</b></p>
)

/** A tick in the colour of its amount. */
export const Tick = ({ color }) => <i style={{ '--k': color }} aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-6.5" /></svg></i>
