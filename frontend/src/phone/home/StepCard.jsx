import { useNavigate } from 'react-router-dom'
import { formatNumber } from '../../lib/numbers'
import { Tile } from '../kit/Symbol'
import { cellOf } from './steps'

function Cell({ ticket, filter, onOpen }) {
  const navigate = useNavigate()
  const { n, text, note, isLate, isOthers, spoken } = cellOf(ticket, filter)
  const open = () => (ticket.holder === 'reminder' ? navigate(ticket.url) : onOpen(ticket))
  return (
    <button type="button" className={isOthers ? 'is-theirs' : undefined} aria-label={spoken} data-queue={ticket.queue_key} disabled={!n} onClick={open}>
      <b>{formatNumber(n)}{note && <em className={isLate ? 'pn-late' : undefined}> {note}</em>}</b> <span>{text}</span>
    </button>
  )
}

/** One step of the work: a number for each of its queues.
 * @param {{ step: ReturnType<typeof import('./steps').stepsOf>[number], filter: string | null, onOpen: (ticket: object) => void }} props */
export default function StepCard({ step, filter, onOpen }) {
  const count = step.tickets.length
  return (
    <section className="pn-card pn-phase" data-step={step.key} aria-label={step.name} style={{ '--rows': Math.ceil(count / (count === 2 || count === 4 ? 2 : 3)) }}>
      <h2><Tile app={step.app} status={step.status} tone={step.tone} solid />{step.name}</h2>
      <div className={`pn-cells n${count}`}>
        {step.tickets.map((ticket) => <Cell key={ticket.queue_key} ticket={ticket} filter={filter} onOpen={onOpen} />)}
      </div>
    </section>
  )
}
