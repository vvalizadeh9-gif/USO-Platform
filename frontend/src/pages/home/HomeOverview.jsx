import { formatNumber } from '../../lib/numbers'
import { WAITING, statusParts } from './homeLogic'
import useCountUp from './useCountUp'

/** One key number: a toggle that filters the work cards. */
function KeyNumber({ count, label, mark, filterKey, filter, onFilter, testId }) {
  const shown = useCountUp(count)
  return (
    <button
      type="button"
      className="uh-number"
      data-hot={filterKey === 'late' && count > 0 ? '' : undefined}
      data-status={filterKey ?? 'all'}
      aria-pressed={filter === filterKey}
      aria-label={`${formatNumber(count)} ${label}`}
      onClick={() => onFilter(filterKey)}
    >
      <b data-testid={testId}>{formatNumber(shown)}</b>
      <span>{mark && <i className={`uh-mark ${mark}`} aria-hidden="true" />}{label}</span>
    </button>
  )
}

/**
 * Home's numbers (UEP-73): To do and its parts in one clear box, With others
 * in its own. Each filters the cards; To do shows everything again. "No date"
 * joins only above zero, so the parts always add up to To do.
 */
export default function HomeOverview({ totals, filter, onFilter }) {
  const shared = { filter, onFilter }
  return (
    <section className="uh-numbers" aria-label="Your numbers">
      <div className="uh-glass is-own">
        {statusParts(totals).map((p) => (
          <KeyNumber key={p.key} {...shared} filterKey={p.key} label={p.label} mark={p.cls} count={p.count} />
        ))}
        <KeyNumber {...shared} filterKey={null} label="To do" count={totals.todo || 0} testId="todo-number" />
      </div>
      <div className="uh-glass">
        <KeyNumber {...shared} filterKey={WAITING} label="With others" count={totals.waiting || 0} testId="waiting-number" />
      </div>
    </section>
  )
}

/** The numbers box while Home loads, or when it could not. */
export function OverviewNote({ children, testId }) {
  return (
    <div className="uh-numbers" data-testid={testId}>
      <p className="uh-glass is-all">{children}</p>
    </div>
  )
}
