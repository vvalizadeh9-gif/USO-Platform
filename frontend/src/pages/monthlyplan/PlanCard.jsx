import Icon from '../../components/Icon'
import { Shamsi } from '../../components/DateText'
import { StatusPill } from '../../components/ui'
import { figure } from './figures'
import { MAX_COMMITTED, isAnswering, isEditable } from './planForm'

/** What the PM said: the comment to answer, or one from an earlier return.
 * Text, never markup: it is typed by one user and read by another. */
function PmComment({ planning }) {
  if (!planning.return_comment) return null
  if (!isAnswering(planning.status)) {
    return <p className="cp-card-line">Returned earlier: <bdi dir="auto">“{planning.return_comment}”</bdi></p>
  }
  return (
    <p className="cp-comment" role="status">
      <b>{planning.returned_by ? `${planning.returned_by}, PM` : 'The PM sent this back'}</b>{': '}
      <bdi className="cp-fa" dir="auto">{planning.return_comment}</bdi>
    </p>
  )
}

function Adjusted({ planning }) {
  if (planning.status !== 'Approved' || planning.asked_count == null) return null
  const text = `Adjusted by the PM from ${planning.asked_count} to ${planning.committed_count}${planning.decision_comment ? ` — ${planning.decision_comment}` : ''}`
  return <p className="cp-card-line" dir="auto">{text}</p>
}

/** One stream's number for the planning month: its field or its locked
 * figure, its status, last month's delivery and what the PM said about it. */
export default function PlanCard({ stream, planning, last, value, error, showVersion, busy, onChange, onHistory }) {
  const id = `pip-count-${stream.key}`
  const errorId = `${id}-error`
  return (
    <section className="cp-card" data-stream={stream.key} aria-label={stream.name}>
      <header className="cp-card-head">
        <i className="cp-dot" style={{ background: stream.color }} aria-hidden="true" />
        <h3>{stream.name}</h3>
        <StatusPill status={planning.status || 'Not started'} />
        {planning.version && (
          <button type="button" className="cp-icon-btn" onClick={onHistory} aria-label={`${stream.name} history`} title="History">
            <Icon name="recently-viewed" size={16} />
          </button>
        )}
      </header>
      {isEditable(planning.status) ? (
        <label className={`cp-field${error ? ' is-bad' : ''}`} htmlFor={id}>
          <input
            id={id}
            className="tnum"
            type="number"
            min="0"
            max={MAX_COMMITTED}
            step="1"
            inputMode="numeric"
            aria-label={`${stream.name} plan`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            disabled={busy}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          <span>{stream.unit}</span>
        </label>
      ) : (
        <p className="cp-locked"><b className="tnum">{figure(planning.committed_count)}</b> <span>{stream.unit}</span></p>
      )}
      {error && <p className="cp-error" id={errorId} role="alert">{error}</p>}
      <p className="cp-card-line">
        {last && <>Last month (<Shamsi>{last.shamsi_month_name}</Shamsi>): <b className="tnum">{figure(last.delivered)}</b> delivered</>}
        {showVersion && <>{last && ' · '}Version {planning.version || 1}</>}
        {planning.is_late && <span className="cp-late"> · Handed in late</span>}
      </p>
      <PmComment planning={planning} />
      <Adjusted planning={planning} />
    </section>
  )
}
