// Filing's right column (UEP-22 §3.1): the case's timeline, written by every
// save. Event dates are Gregorian ("18 Sep"); letter dates Shamsi in Persian.
// UEP-41: the step list is shared with the filling panel's History popover
// (`compact`: the first step's date and "Now" sit in the day column).
import { formatDayMonth } from '../../lib/dates'
import { toPersianDigits } from '../../lib/persianDigits'
import { viewScan } from '../mywork/api'

const dotClass = (step, compact) => {
  if (step.kind === 'now') return compact ? 'is-now-accent' : `is-now is-${step.state}`
  if (step.kind === 'rejected' || step.kind === 'returned') return 'is-rejected'
  if (step.kind === 'approved') return 'is-approved'
  if (step.kind === 'submitted' || step.kind === 'fixed' || step.kind === 'filed') return 'is-waiting'
  if (step.kind === 'comment') return 'is-comment'
  return 'is-neutral'
}

function Letter({ letter }) {
  if (!letter) return null
  const parts = [letter.no && `Letter ${toPersianDigits(letter.no)}`, letter.date_shamsi && toPersianDigits(letter.date_shamsi)]
    .filter(Boolean).join(' · ')
  return (
    <span className="fl-step-sub fa">
      {parts}
      {letter.evidence_id && (
        <button type="button" className="fl-link" onClick={() => viewScan(letter.evidence_id, 'letter').catch(() => {})}>
          View letter
        </button>
      )}
    </span>
  )
}

/** The day column: "+3 d" from the step before; compact, the first step's
 * date and "Now" for today. */
function DayColumn({ step, first, compact }) {
  const now = step.kind === 'now'
  if (compact && first) return <span className="fl-delta is-date">{formatDayMonth(step.date)}</span>
  if (compact && now) return <span className="fl-delta is-now">Now</span>
  if (!step.status_step || step.delta_days == null || step.kind === 'dt') return null
  return <span className={`fl-delta${now ? (step.over_sla ? ' is-late' : ' is-now') : ''}`}>+{step.delta_days} d</span>
}

function Step({ step, first, last, compact, nowNote }) {
  return (
    <li className="fl-step">
      <span className="fl-step-delta">
        <DayColumn step={step} first={first} compact={compact} />
      </span>
      <span className="fl-step-rail" aria-hidden="true">
        <span className={`fl-step-dot ${dotClass(step, compact)}`} />
        {!last && <span className="fl-step-line" />}
      </span>
      <div className="fl-step-body">
        <div className="fl-step-head">
          <span className={`fl-step-title${step.kind === 'rejected' ? ' is-rejected' : ''}${step.kind === 'comment' ? ' is-comment' : ''}${step.kind === 'now' && step.over_sla ? ' fl-danger' : ''}`}>
            {step.title}
          </span>
          {!compact && <span className="fl-step-date">{step.kind === 'now' ? 'Today' : formatDayMonth(step.date)}</span>}
        </div>
        {step.sub && <span className="fl-step-sub">{step.sub}</span>}
        {step.kind === 'now' && compact && <span className="fl-step-sub">{`${step.delta_days} d in basket`}{nowNote ? ` · ${nowNote}` : ''}</span>}
        <Letter letter={step.letter} />
        {step.note && <span className="fl-step-note">{step.note}</span>}
      </div>
    </li>
  )
}

/** A timeline's steps, oldest first. */
export function HistorySteps({ steps, compact = false, nowNote }) {
  return (
    <ol className={`fl-steps${compact ? ' is-compact' : ''}`}>
      {steps.map((step, i) => (
        <Step key={`${step.kind}-${i}`} step={step} first={i === 0} last={i === steps.length - 1}
          compact={compact} nowNote={nowNote} />
      ))}
    </ol>
  )
}

export default function HistoryPanel({ authority, history, error, onRetry }) {
  return (
    <section className="fl-history" aria-label={`${authority} history`}>
      <div className="fl-history-head">
        <span>
          <h2 className="fl-history-title">{authority} history</h2>
          {history && (
            <span className="fl-history-sub">
              {history.dt_legacy ? 'Imported from CPM' : 'DT approved'} {formatDayMonth(history.dt_date)}
            </span>
          )}
        </span>
        {history && (
          <span className="fl-history-total">
            <span className="fl-history-days">{history.days_since_dt} d</span>
            <span className="fl-history-sub">since DT</span>
          </span>
        )}
      </div>
      <div className="fl-history-list">
        {error && (
          <div className="fl-error" role="alert">
            <span>{error}</span>
            <button type="button" className="uw-btn uw-btn-sm" onClick={onRetry}>Retry</button>
          </div>
        )}
        {!history && !error && <div className="fl-skeleton" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className="fl-skel-row" />)}</div>}
        {history && <HistorySteps steps={history.steps} />}
      </div>
    </section>
  )
}
