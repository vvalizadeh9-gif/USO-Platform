import TotalsRow from '../../../components/insights-kit/TotalsRow'
import { totalCards, totalSelection } from './model'

/** Drive-tested, accepted, and what is left with its parts. */
export default function Totals({ data, stream, unit, onOpen }) {
  return <TotalsRow thin {...totalCards(data, stream, unit)} onOpen={(key) => onOpen(totalSelection(data, stream, key))} />
}
