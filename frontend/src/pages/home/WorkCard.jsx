import { Link, useNavigate } from 'react-router-dom'
import AppGlyph from '../../components/AppGlyph'
import Icon from '../../components/Icon'
import { useAuth } from '../../context/AuthContext'
import { APPS, appRoute, appState, appsFor } from '../../shell/appRegistry'
import { formatNumber } from '../../lib/numbers'
import { CARD_APP, WAITING, cardSections, mojriRow, ownTotal, rowCount, rowStatus, statusLabel, unitFor } from './homeLogic'

const appById = (id) => APPS.find((a) => a.id === id)

/** Rows a card shows at full height; with more they shrink (home.css). */
const FULL_ROWS = 3

/** A row's second line: a late label, red only for the viewer's own work. */
function RowStatus({ late, own, children }) {
  return <small className={late && own ? 'uh-late' : undefined}>{children}</small>
}

function Row({ queueKey, label, status, count, ariaLabel, countKey, onClick }) {
  return (
    <button type="button" className="uh-row" data-queue={queueKey} aria-label={ariaLabel} onClick={onClick}>
      <span className="uh-row-text">
        <b>{label}</b>
        {status}
      </span>
      {/* Remounts on a filter change, so only the count moves. */}
      <b key={countKey} className="uh-count" data-testid={`count-${queueKey}`}>{formatNumber(count)}</b>
    </button>
  )
}

/** One queue: its name, how late it is, how many. Opens the list behind it. */
function QueueRow({ ticket, filter, onOpen }) {
  const n = rowCount(ticket, filter)
  const status = rowStatus(ticket, filter)
  const what = filter && filter !== WAITING ? `, ${statusLabel(filter).toLowerCase()}` : ''
  return (
    <Row
      queueKey={ticket.queue_key}
      label={ticket.short_label}
      count={n}
      countKey={filter || 'all'}
      ariaLabel={`${ticket.short_label}, ${formatNumber(n)} ${unitFor(n, ticket.unit)}${what || `, ${status.text.toLowerCase()}`}, show list`}
      status={<RowStatus late={status.late} own={ticket.holder === 'self'}>{status.text}</RowStatus>}
      onClick={() => onOpen(ticket)}
    />
  )
}

/** The Mojri tracker (a reminder, never counted): days since the last
 * upload, late once that is past the follow-up days. Opens its page. */
function MojriRow({ ticket, filter }) {
  const navigate = useNavigate()
  const { days, stale, text } = mojriRow(ticket)
  return (
    <Row
      queueKey={ticket.queue_key}
      label={ticket.short_label}
      count={days}
      countKey={filter || 'all'}
      ariaLabel={`Mojri tracker, ${stale ? `late, ${text}` : `${days} days since the last upload`}`}
      status={<RowStatus late={stale} own>{stale ? `Late, ${text}` : text}</RowStatus>}
      onClick={() => navigate(ticket.url)}
    />
  )
}

export function CardHeader({ groupKey, headingId, note }) {
  const { user } = useAuth()
  const app = appById(CARD_APP[groupKey])
  // The arrow opens the app's first page this user may open.
  const openable = appsFor(user).find((a) => a.id === app.id)
  return (
    <header className="uh-card-head">
      <AppGlyph app={app} solid />
      <div>
        <h3 id={headingId}>{app.name}</h3>
        <p>{note}</p>
      </div>
      {openable && (
        <Link to={appRoute(openable)} state={appState(app)} className="uh-open" aria-label={`Open ${app.name}`} title={`Open ${app.name}`}>
          <Icon name="arrow--right" size={20} />
        </Link>
      )}
    </header>
  )
}

/** What a card says under its name. */
function headerNote(groupKey, todo, othersHold) {
  if (todo > 0) return `${formatNumber(todo)} to do`
  if (!othersHold) return 'Nothing to do'
  return groupKey === 'acceptance' ? 'Waiting on ICT and CRA' : 'Waiting on others'
}

/** A queue's row, the reminder included. */
export function TicketRow({ ticket, filter, onOpenQueue }) {
  return ticket.holder === 'reminder'
    ? <MojriRow ticket={ticket} filter={filter} />
    : <QueueRow ticket={ticket} filter={filter} onOpen={onOpenQueue} />
}

function nothingText(filter) {
  if (filter === WAITING) return 'Nothing with others'
  return filter === 'no_date' ? 'Nothing without a date' : `Nothing ${statusLabel(filter).toLowerCase()} for you`
}

/**
 * One area of work (UEP-73): the app's tile, name and what is to do, an arrow
 * that opens the app, then a row per live queue -- the viewer's own first, and
 * the ones others hold after them.
 */
export default function WorkCard({ group, filter, index = 0, onOpenQueue }) {
  const headingId = `home-card-${group.key}`
  const all = cardSections(group.tickets)
  const { mine, theirs } = cardSections(group.tickets, filter)
  const rows = mine.length + theirs.length
  const row = (t) => <TicketRow key={t.queue_key} ticket={t} filter={filter} onOpenQueue={onOpenQueue} />
  return (
    <article
      className="uh-card uh-work-card"
      aria-labelledby={headingId}
      data-card={group.key}
      style={{ '--i': index, '--rows': Math.max(rows, FULL_ROWS) }}
    >
      <CardHeader groupKey={group.key} headingId={headingId}
        note={headerNote(group.key, ownTotal(group.tickets), all.theirs.length > 0)} />
      {mine.map(row)}
      {mine.length > 0 && theirs.length > 0 && (
        <p className="uh-sub" data-testid={`waiting-${group.key}`}>Waiting on others</p>
      )}
      {theirs.map(row)}
      {rows === 1 && !filter && <p className="uh-end">Nothing else is waiting</p>}
      {rows === 0 && (
        <p className="uh-end is-clear"><Icon name="checkmark--outline" size={20} />{nothingText(filter)}</p>
      )}
    </article>
  )
}
