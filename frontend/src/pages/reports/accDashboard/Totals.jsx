import TotalsRow from '../../../components/insights-kit/TotalsRow'
import { amount, otherUnit, unitWord } from '../../../components/insights-kit/format'
import { totalsOf } from './model'

const ICONS = { tested: 'tested', accepted: 'accepted', remaining: 'remaining', waiting: 'waiting', review: 'waiting', rejected: 'rejected', notFiled: 'notFiled' }

function cardOf(total, unit) {
  const second = amount(total.count, otherUnit(unit))
  return {
    key: total.key, tone: ICONS[total.key], icon: ICONS[total.key], name: total.name,
    value: total.count[unit], unit: unitWord(total.count[unit], unit), second, percent: total.percent,
    label: `${total.name}: ${amount(total.count, unit)}, ${second}, ${total.percent}% of the drive-tested villages. Show details`,
  }
}

/** Drive-tested, accepted, and what is left with its parts. */
export default function Totals({ data, stream, unit, onOpen }) {
  const { past, tested, accepted, remaining, parts } = totalsOf(data, stream)
  const all = [tested, accepted, remaining, ...parts]
  const open = (key) => {
    const total = all.find((t) => t.key === key)
    onOpen({ ...total.open, name: total.name })
  }
  const card = (total) => cardOf(total, unit)
  return <TotalsRow lead={[card(tested), card(accepted)]} whole={card(remaining)} parts={parts.map(card)} linked={!past} onOpen={open} />
}
