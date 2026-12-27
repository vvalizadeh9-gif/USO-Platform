import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatNumber } from '../../lib/numbers'
import { extraTickets } from './progressModel'
import { CardHeader, TicketRow } from './WorkCard'

function PartText({ part }) {
  return (
    <>
      <i className={`uh-key is-${part.tone}`} aria-hidden="true" />
      <span className="uh-row-text">
        <b>{part.label}</b>
        <small>{part.note}</small>
      </span>
      <b className={`uh-count${part.count ? '' : ' is-zero'}`} data-testid={`part-${part.key}`}>{formatNumber(part.count)}</b>
    </>
  )
}

/** One holder's share. It opens its list, its page, or the card's steps. */
function PartRow({ part, onOpenQueue, onShowSteps }) {
  if (part.to) return <Link className="uh-row uh-part" to={part.to}><PartText part={part} /></Link>
  const open = part.ticket ? () => onOpenQueue(part.ticket) : onShowSteps
  return <button type="button" className="uh-row uh-part" onClick={open}><PartText part={part} /></button>
}

function Steps({ id, steps }) {
  return (
    <ol className="uh-steps" id={id}>
      {steps.map((step) => (
        <li key={step.key}>
          <Link className={`uh-step${step.count ? '' : ' is-zero'}`} to={step.to}>
            <i className={`uh-node is-${step.tone}`} aria-hidden="true" />
            <span>{step.label}</span>
            <b data-testid={`step-${step.key}`}>{formatNumber(step.count)}</b>
          </Link>
        </li>
      ))}
    </ol>
  )
}

/**
 * One area's unfinished work: the total, a bar split by who holds it, then a
 * line per holder. A card with steps swaps the holders for them on request.
 * Queues the total does not count keep their own row underneath.
 */
export default function SummaryCard({ group, summary, index = 0, onOpenQueue }) {
  const [showSteps, setShowSteps] = useState(false)
  const headingId = `home-card-${group.key}`
  const stepsId = `home-steps-${group.key}`
  const { note, total, unit, parts, steps } = summary
  return (
    <article className="uh-card uh-work-card" aria-labelledby={headingId} data-card={group.key} style={{ '--i': index }}>
      <CardHeader groupKey={group.key} headingId={headingId} note={note} />
      <p className="uh-total"><b data-testid={`total-${group.key}`}>{formatNumber(total)}</b> {unit}</p>
      <div className="uh-split" aria-hidden="true">
        {parts.filter((p) => p.count > 0).map((p) => <i key={p.key} className={`is-${p.tone}`} style={{ flexGrow: p.count }} />)}
      </div>
      {showSteps
        ? <Steps id={stepsId} steps={steps} />
        : parts.map((part) => <PartRow key={part.key} part={part} onOpenQueue={onOpenQueue} onShowSteps={() => setShowSteps(true)} />)}
      {extraTickets(group).length > 0 && group.key !== 'plans' && (
        <div className="uh-extra">
          {extraTickets(group).map((t) => <TicketRow key={t.queue_key} ticket={t} filter={null} onOpenQueue={onOpenQueue} />)}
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
