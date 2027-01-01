import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatNumber } from '../../lib/numbers'
import RollingNumber from './RollingNumber'
import { extraTickets } from './progressModel'
import { CardHeader, TicketRow } from './WorkCard'

function PartText({ part }) {
  return (
    <>
      <span className="uh-row-text">
        <b>{part.label}</b>
        {part.note && <small>{part.note}</small>}
      </span>
      {part.late > 0 && <em className="uh-late">{formatNumber(part.late)} late</em>}
      <b className={`uh-count${part.count ? '' : ' is-zero'}`} data-testid={`part-${part.key}`}>{formatNumber(part.count)}</b>
    </>
  )
}

/** The viewer's own line is the one that lights up when a task comes in. */
const rowClass = (part) => `uh-row uh-part${part.tone === 'own' ? ' is-own' : ''}`

/** One holder's share. It opens its list, its page, or the rows behind it. */
function PartRow({ part, onOpenQueue, onShowSteps }) {
  if (part.to) return <Link className={rowClass(part)} to={part.to}><PartText part={part} /></Link>
  const open = part.ticket ? () => onOpenQueue(part.ticket) : onShowSteps
  return <button type="button" className={rowClass(part)} onClick={open}><PartText part={part} /></button>
}

/** The queues behind "Your action" on a card without steps. */
function Queues({ tickets, onOpenQueue }) {
  return <div className="uh-extra">{tickets.map((t) => <TicketRow key={t.queue_key} ticket={t} filter={null} onOpenQueue={onOpenQueue} />)}</div>
}

function Steps({ id, steps }) {
  return (
    <ol className="uh-steps" id={id}>
      {steps.map((step) => (
        <li key={step.key}>
          <Link className={`uh-step${step.count ? '' : ' is-zero'}`} to={step.to}>
            <i className="uh-node" aria-hidden="true" />
            <span>{step.label}</span>
            <b data-testid={`step-${step.key}`}>{formatNumber(step.count)}</b>
          </Link>
        </li>
      ))}
    </ol>
  )
}

/**
 * One area's unfinished work: the total, then a line per holder, in
 * words and numbers. The only colour is red, for what is late. A card with steps swaps the holders for them on request.
 * Queues the total does not count keep their own row underneath.
 */
export default function SummaryCard({ group, summary, index = 0, isNew = false, onOpenQueue }) {
  const [showSteps, setShowSteps] = useState(false)
  const headingId = `home-card-${group.key}`
  const stepsId = `home-steps-${group.key}`
  const { note, total, unit, aside, parts, steps, extra = extraTickets(group) } = summary
  return (
    <article className="uh-card uh-work-card" aria-labelledby={headingId} data-card={group.key} data-new={isNew || undefined} style={{ '--i': index }}>
      <CardHeader groupKey={group.key} headingId={headingId} note={note} />
      <p className="uh-total"><RollingNumber value={total} testId={`total-${group.key}`} /> {unit}{aside && <small>{aside}</small>}</p>
      {showSteps && steps
        ? <Steps id={stepsId} steps={steps} />
        : parts.map((part) => <PartRow key={part.key} part={part} onOpenQueue={onOpenQueue} onShowSteps={() => setShowSteps((v) => !v)} />)}
      {showSteps && !steps && <Queues tickets={parts.find((p) => p.tickets).tickets} onOpenQueue={onOpenQueue} />}
      {extra.length > 0 && group.key !== 'plans' && (
        <div className="uh-extra">
          {extra.map((t) => <TicketRow key={t.queue_key} ticket={t} filter={null} onOpenQueue={onOpenQueue} />)}
        </div>
      )}
      {steps && (
        <button type="button" className="uh-more" aria-expanded={showSteps} aria-controls={stepsId} onClick={() => setShowSteps((v) => !v)}>
          {showSteps ? 'Back to summary' : 'View all steps'}<i aria-hidden="true" />
        </button>
      )}
    </article>
  )
}
