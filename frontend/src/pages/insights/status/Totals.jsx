import TotalCard from '../../../components/insights-kit/TotalCard'
import { useTip } from '../../../components/insights-kit/tip'
import { totalsOf } from './model'

/** How far the villages are: each step a card, and the three approvals in one
 * card because they share one base, the drive-tested villages. */
export default function Totals({ chain, own, onOpen }) {
  const tipOf = useTip()
  const totals = totalsOf(chain, own)
  const card = ({ key, approval, tip, ...props }) => (
    <TotalCard key={key} data-testid={`total-${key}`} className={approval ? '' : 'is-lead'} {...props} {...(tip && tipOf(tip))}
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
