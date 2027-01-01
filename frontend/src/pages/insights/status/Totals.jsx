import TotalCard from '../../../components/insights-kit/TotalCard'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import { totalsOf } from './model'

/** How far the villages are: each step a card, and the three approvals in one
 * card because they share one base, the drive-tested villages. `slim`: one line. */
export default function Totals({ chain, own, slim, onOpen }) {
  const tipOf = useTip()
  const totals = totalsOf(chain, own)
  if (slim) return <TotalsLine totals={totals} onOpen={onOpen} />
  const of = { on_air: 'of all', dt_done: own ? 'of your sites' : 'of on air', ict_approved: 'of tested' }
  const card = ({ key, approval, tip, second, ...props }) => (
    <TotalCard second={<>{second}{of[key] && <span className="sn-of">{of[key]}</span>}</>} key={key} data-testid={`total-${key}`} className={approval ? '' : 'is-lead'} {...props} {...(tip && tipOf(tip))}
      onClick={() => onOpen({ name: props.name, base: [{ key: 'col', value: key }] })} />
  )
  const lead = totals.filter((total) => !total.approval)
  return (
    <section className="ik-totals st-totals" style={{ '--lead-n': lead.length }} aria-label="How far the villages are">
      {lead.map(card)}
      <div className="ik-total-group st-approvals">{totals.filter((total) => total.approval).map(card)}</div>
    </section>
  )
}

/** The same totals in one line, over a view that is about something else. */
function TotalsLine({ totals, onOpen }) {
  const tipOf = useTip()
  return (
    <section className="ik-card st-line" aria-label="How far the villages are">
      {totals.map(({ key, name, value, percent, label, tip }) => (
        <button key={key} type="button" data-testid={`total-${key}`} aria-label={label} {...(tip && tipOf(tip))}
          onClick={() => onOpen({ name, base: [{ key: 'col', value: key }] })}>
          <span>{name}</span><b>{fmtCount(value)}</b>{percent != null && <small>{percent}%</small>}
        </button>
      ))}
    </section>
  )
}
