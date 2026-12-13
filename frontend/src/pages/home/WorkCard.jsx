import { Link, useNavigate } from 'react-router-dom'
import Icon from '../../components/Icon'
import AppTile from '../../shell/AppTile'
import { useAuth } from '../../context/AuthContext'
import { APPS, appRoute, appState, appsFor } from '../../shell/appRegistry'
import { formatNumber } from '../../lib/numbers'
import { STATUSES, cardSections, metaText, mojriRow, rowCount, statusLabel, ticketParts, unitFor } from './homeLogic'

// Each card is its app's: tile colour and icon from the registry.
const CARD_APP = { drive_test: 'drive-test', acceptance: 'acceptance', plans: 'monthly-plan' }
const appById = (id) => APPS.find((a) => a.id === id)

/** The card's 4px status bar under its header: the late / due / on time /
 * no date parts of the viewer's own rows. With a status filter on, the
 * other parts dim. */
function CardStrip({ tickets, filter }) {
  const sum = (key) => tickets.reduce((n, t) => n + (t[key] || 0), 0)
  const parts = ticketParts(Object.fromEntries(STATUSES.map((s) => [s.key, sum(s.key)])))
  return (
    <span className="hw-strip" aria-hidden="true">
      {parts.map((p, i) => (
        <i
          key={p.key}
          className={`${p.cls}${filter && filter !== p.key && filter !== 'waiting' ? ' is-dim' : ''}`}
          style={{ flexGrow: p.count, '--i': i }}
        />
      ))}
    </span>
  )
}

/** "3 late, oldest 12 days": late in red, then the meta line. */
function Detail({ late, meta }) {
  if (!late) return meta
  return <><b className="hw-late">{formatNumber(late)} late</b>{meta && `, ${meta.charAt(0).toLowerCase()}${meta.slice(1)}`}</>
}

/** One queue: count box, label and detail line, chevron. Every row looks the
 * same: none is singled out as "next". The count remounts on a filter change,
 * so it swaps in (UEP-49 §5.4). */
function QueueRow({ ticket, filter, index, onOpen }) {
  const n = rowCount(ticket, filter)
  const unit = unitFor(n, ticket.unit)
  const late = filter === 'late' && n > 0
  const filtered = filter ? `, ${statusLabel(filter).toLowerCase()}` : ''
  const meta = metaText(ticket)
  return (
    <button
      type="button"
      className={`hw-qrow${filter && n === 0 ? ' is-dim' : ''}${ticket.holder === 'others' ? ' is-theirs' : ''}`}
      style={{ '--r': index }}
      data-queue={ticket.queue_key}
      aria-label={`${ticket.short_label}, ${formatNumber(n)} ${unit}${filtered}, show list`}
      onClick={(e) => onOpen(ticket, e.currentTarget)}
    >
      <span key={filter || 'all'} className={`hw-qcount${late ? ' is-late' : ''}`} data-testid={`count-${ticket.queue_key}`}>
        {formatNumber(n)}
      </span>
      <span className="hw-qtext">
        <span className="hw-qlabel">{ticket.short_label}</span>
        {(ticket.late > 0 || meta) && <span className="hw-qmeta"><Detail late={ticket.late} meta={meta} /></span>}
      </span>
      <Icon name="chevron--right" size={16} className="hw-chev" />
    </button>
  )
}

/** The Mojri tracker (a reminder, never counted): days since the last
 * upload, red once that is past the follow-up days. Opens its page. */
function MojriRow({ ticket, filter, index }) {
  const navigate = useNavigate()
  const row = mojriRow(ticket)
  const dim = filter && !(filter === 'late' && row.stale)
  return (
    <button
      type="button"
      className={`hw-qrow hw-mojri${dim ? ' is-dim' : ''}`}
      style={{ '--r': index }}
      data-queue={ticket.queue_key}
      aria-label={`Mojri tracker, ${row.stale ? `late, ${row.text}` : `${row.days} days since the last upload`}`}
      onClick={() => navigate(ticket.url)}
    >
      <span className={`hw-qcount${row.stale ? ' is-late' : ''}`}>{formatNumber(row.days)}</span>
      <span className="hw-qtext">
        <span className="hw-qlabel">{ticket.short_label}</span>
        <span className="hw-qmeta">
          {row.stale ? <><span className="hw-late">Late</span>, {row.text}</> : row.text}
        </span>
      </span>
      <Icon name="chevron--right" size={16} className="hw-chev" />
    </button>
  )
}

/** Contractor PIP this month: delivered against target. Opens the PIP by
 * contractor when `onOpen` is given (PM). */
function PlanProgress({ plan, onOpen }) {
  const target = plan.pip || 0
  const pct = target ? Math.min(100, Math.round((plan.delivered / target) * 100)) : 0
  const days = `${formatNumber(plan.days_left)} ${plan.days_left === 1 ? 'day' : 'days'} left`
  const body = (
    <>
      <span className="hw-plan-head">Contractor PIP this month</span>
      <span className="hw-plan-figures">
        <b>{target ? `${pct}%` : 'No plan'}</b>
        <span>{formatNumber(plan.delivered)} of {target ? formatNumber(target) : '—'} sites</span>
        <span className="hw-plan-days">{days}</span>
      </span>
      <span className="hw-plan-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Contractor PIP this month">
        <i style={{ '--pct': `${pct}%` }} />
      </span>
    </>
  )
  if (!onOpen) return <div className="hw-plan">{body}</div>
  return (
    <button
      type="button"
      className="hw-plan is-button"
      data-testid="pip"
      aria-label={`Contractor PIP this month, ${pct}%, show by contractor`}
      onClick={(e) => onOpen(e.currentTarget)}
    >
      {body}
    </button>
  )
}

/**
 * A card per area of work (UEP-27 §4.2, UEP-49 §4): the app tile, name, the
 * viewer's own count and an arrow that opens the app; a status bar; the
 * viewer's own queues, then the ones others hold under "Waiting on others".
 */
export default function WorkCard({ group, plan, filter, index = 0, rowStart = 0, onOpenQueue, onOpenPip }) {
  const app = appById(CARD_APP[group.key])
  // The arrow opens the app's first page this user may open.
  const { user } = useAuth()
  const openable = appsFor(user).find((a) => a.id === app.id)
  const headingId = `home-card-${group.key}`
  const { mine, theirs } = cardSections(group.tickets)
  const own = mine.filter((t) => t.holder === 'self')
  const todo = own.reduce((n, t) => n + t.count, 0)
  // The count column fits the card's longest number, so 4,569 stays in its box.
  const chars = Math.max(1, ...[...mine, ...theirs].map((t) => formatNumber(t.holder === 'reminder' ? mojriRow(t).days : t.count).length))
  let r = rowStart
  const row = (t) => (t.holder === 'reminder'
    ? <MojriRow key={t.queue_key} ticket={t} filter={filter} index={r++} />
    : <QueueRow key={t.queue_key} ticket={t} filter={filter} index={r++} onOpen={onOpenQueue} />)
  return (
    <article className="hw-card" aria-labelledby={headingId} data-card={group.key} style={{ '--i': index, '--hw-qchars': chars }}>
      <header className="hw-head">
        <AppTile app={app} size={32} />
        <h3 id={headingId}>{group.label}</h3>
        {todo > 0 && <span className="hw-todo">{formatNumber(todo)} to do</span>}
        {openable && (
          <Link to={appRoute(openable)} state={appState(app)} className="hw-open" aria-label={`Open ${app.name}`} title={`Open ${app.name}`}>
            <Icon name="arrow--right" size={16} />
          </Link>
        )}
      </header>
      <CardStrip tickets={own} filter={filter} />
      <div className="hw-rows">
        {mine.map(row)}
        {theirs.length > 0 && (
          <>
            <p className="hw-sub" data-testid={`waiting-${group.key}`}>Waiting on others</p>
            {theirs.map(row)}
          </>
        )}
        {plan && <PlanProgress plan={plan} onOpen={onOpenPip} />}
      </div>
    </article>
  )
}
