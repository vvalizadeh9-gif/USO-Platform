import { Link } from 'react-router-dom'
import Icon from '../../../components/Icon'
import MonthLabel from '../../../components/MonthLabel'
import Section from '../../../components/Section'
import { fmt, monthView, selectableKeys, signed } from './model'

/**
 * One month of one stream against its plans, beside the chart (UEP-41).
 *
 * One row per plan the reader may see -- Internal PIP, then Contractor PIP
 * ("Your PIP" for a contractor) -- each Plan, Actual and Gap over a bar with
 * the Today tick in the running month, and one pace line. A contractor with
 * no approved plan sees why and where to fix it. Pinned to the bottom, the
 * running totals at the month's end.
 *
 * Reads the same /acceptance/progress payload as the chart, so the two
 * cannot disagree. Previous and Next stay inside the year, and Next stops at
 * the running month. The month comes from the page (?month=).
 */
export default function PipCard({ state, stream, month, onMonth, isContractor }) {
  const progress = state.data
  const keys = selectableKeys(progress)
  const at = keys.indexOf(month)
  const view = progress ? monthView(progress, stream, month, { isContractor }) : null

  return (
    <Section
      title="PIP"
      tile="calendar"
      inline
      state={state}
      onRetry={state.retry}
      skeletonRows={5}
      className="dt-pip-section acc-pip-section"
      subtitle={view && <MonthLabel label={view.name} suffix={view.isCurrent && ' · in progress'} />}
      actions={
        progress && (
          <span className="acc-steps">
            {view && <span className="acc-pip-chip" data-testid="pip-status">{view.status}</span>}
            <button
              type="button"
              className="btn btn-ghost acc-step"
              aria-label="Previous month"
              disabled={at <= 0}
              onClick={() => onMonth(keys[at - 1])}
            >
              <Icon name="chevron--left" size={16} />
            </button>
            <button
              type="button"
              className="btn btn-ghost acc-step"
              aria-label="Next month"
              disabled={at < 0 || at >= keys.length - 1}
              onClick={() => onMonth(keys[at + 1])}
            >
              <Icon name="chevron--right" size={16} />
            </button>
          </span>
        )
      }
    >
      {() => (view ? <PipBody view={view} /> : <div className="dt-empty">No month of this year has started yet.</div>)}
    </Section>
  )
}

function PipBody({ view }) {
  return (
    <div className="acc-pip">
      {view.plans.length === 0 && (
        <div className="acc-plan">
          <Figures cells={[{ key: 'actual', label: 'Actual', value: fmt(view.approved), testId: 'pip-approved' }]} />
        </div>
      )}
      {view.plans.map((row, i) => (
        <PlanRow key={row.kind} row={row} first={i === 0} />
      ))}
      {view.missing && <MissingPlan missing={view.missing} />}
      <dl className="acc-pip-todate" data-testid="pip-to-date">
        {view.toDate.map((t) => (
          <div key={t.key}>
            <dt>{t.label}</dt>
            <dd className="tnum">{fmt(t.value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Plan · Actual · Gap: three equal columns of 22px figures. */
function Figures({ cells }) {
  return (
    <dl className="acc-plan-figures">
      {cells.map((c) => (
        <div key={c.key}>
          <dt>{c.label}</dt>
          <dd className={`tnum${c.tone ? ` acc-tone-${c.tone}` : ''}`} data-testid={c.testId}>{c.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function PlanRow({ row, first }) {
  const cells = [
    { key: 'plan', label: 'Plan', value: fmt(row.plan), tone: row.noPlan ? 'none' : undefined },
    { key: 'actual', label: 'Actual', value: fmt(row.act), testId: first ? 'pip-approved' : undefined },
    { key: 'gap', label: 'Gap', value: row.noPlan ? '—' : signed(row.gap), tone: row.noPlan ? 'none' : row.behind ? 'danger' : undefined },
  ]
  return (
    <div className="acc-plan" data-plan={row.kind}>
      <div className="acc-plan-head">
        <span className="acc-plan-name">
          <i className={`acc-key acc-key-${row.kind}`} aria-hidden="true" />
          {row.label}
        </span>
        {row.note && <span className="acc-plan-note">{row.note}</span>}
      </div>
      <Figures cells={cells} />
      {!row.noPlan && (
        <div
          className="dt-plan-progress acc-plan-bar"
          role="img"
          aria-label={`${row.label}: ${fmt(row.act)} of ${fmt(row.plan)}`}
        >
          <span className="dt-plan-progress-fill" style={{ width: `${row.bar}%` }} />
          {row.today != null && (
            <span className="acc-plan-today" style={{ left: `${row.today}%` }} aria-hidden="true" data-testid="pip-today" />
          )}
        </div>
      )}
      {row.line && <p className="acc-plan-line" data-testid="pip-line">{row.line}</p>}
    </div>
  )
}

function MissingPlan({ missing }) {
  return (
    <div className="acc-pip-missing" data-testid="pip-missing">
      <span>
        <b>{missing.title}</b>
        {missing.line && <span>{missing.line}</span>}
      </span>
      <Link to={missing.to}>Open Monthly plan →</Link>
    </div>
  )
}
