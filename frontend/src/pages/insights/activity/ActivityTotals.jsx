import TotalCard from '../../../components/insights-kit/TotalCard'
import { TOTALS, amount, isPicked, secondOf } from './model'

/** The four totals. Each filters the list to what it counts. */
export default function ActivityTotals({ totals, view, onPick }) {
  return (
    <section className="ik-totals act-totals" aria-label="Totals">
      {TOTALS.map(({ key, name, unit, tone, icon }) => {
        const second = secondOf(key, totals)
        return (
          <TotalCard key={key} data-testid={`total-${key}`} className="is-lead" tone={tone} icon={icon} name={name}
            value={totals[key]} unit={totals[key] === 1 ? unit.slice(0, -1) : unit} percent={null} line={false}
            second={<span className={second.bad ? 'is-bad' : undefined}>{second.text}</span>}
            label={`${name}: ${amount(totals[key], unit)}, ${second.text}. Filter the list`}
            aria-pressed={isPicked(view, key)} onClick={() => onPick(key)} />
        )
      })}
    </section>
  )
}
