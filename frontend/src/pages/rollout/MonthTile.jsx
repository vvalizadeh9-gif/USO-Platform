import Icon from '../../components/Icon'
import StatusIcon from '../../components/insights-kit/StatusIcon'
import { formatNumber } from '../../lib/numbers'
import Count from './Count'
import { pill, planWords, sparkHeights } from './rolloutModel'

const LOOK = {
  on_air: { icon: 'onAir', tone: 'tested' },
  dt_done: { icon: 'tested', tone: 'accepted' },
  ict_approved: { icon: 'accepted', tone: 'waiting' },
  cra_approved: { icon: 'accepted', tone: 'waiting' },
}

/** One result of this month: villages, with their sites, against last month and
 * against its plan. A result with no plan shows its last six months instead. */
export default function MonthTile({ tile }) {
  const { icon, tone } = LOOK[tile.key]
  const change = pill(tile.delta)
  return (
    <div className={`ik-card rt-tile${tile.plan ? ' has-plan' : ''}`}>
      <span className={`ik-tile ik-tone-${tone}`} aria-hidden="true"><StatusIcon name={icon} /></span>
      <span className="rt-name">{tile.label} <small>this month</small></span>
      <b className="rt-now">{tile.now == null ? '—' : <Count value={tile.now} />}</b>
      {tile.sites != null && <span className="rt-units">villages, {formatNumber(tile.sites)} sites</span>}
      {tile.plan ? <Plan tile={tile} /> : <Spark tile={tile} />}
      {change && (
        <span className={`rt-change${change.up ? '' : ' is-down'}`} role="img" aria-label={change.label} title={change.label}>
          <Icon name={change.up ? 'arrow--up' : 'arrow--down'} size={14} />{change.text}
        </span>
      )}
    </div>
  )
}

function Plan({ tile }) {
  const words = planWords(tile)
  return (
    <>
      <span className={`rt-apart${words.isBehind ? ' is-behind' : ''}`} title={words.due}>{words.text}</span>
      <span className="rt-plan">{words.month}</span>
    </>
  )
}

function Spark({ tile }) {
  return (
    <span className="rt-spark" role="img" aria-label={`${tile.label}, last six months: ${tile.series.map((v) => v ?? 'not recorded').join(', ')}`}>
      {sparkHeights(tile.series).map((height, i) => <i key={i} style={{ height: `${height}%` }} />)}
    </span>
  )
}
