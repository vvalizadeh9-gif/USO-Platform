import { formatNumber } from '../../lib/numbers'
import { WAITING, urgentParts } from './homeLogic'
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
 * Home's numbers: To do, then how much of it is late or due soon, and With
 * others in its own box. Each filters the cards; To do shows everything again.
 * A zero is not drawn: a day with nothing due says so in words instead.
 */
export default function HomeOverview({ totals, filter, onFilter }) {
  const shared = { filter, onFilter }
  const urgent = urgentParts(totals)
  return (
    <section className="uh-numbers" aria-label="Your numbers">
      <div className="uh-glass is-own">
        {totals.todo > 0 && <KeyNumber {...shared} filterKey={null} label="To do" count={totals.todo} testId="todo-number" />}
        {urgent.map((p) => (
          <KeyNumber key={p.key} {...shared} filterKey={p.key} label={p.label} mark={p.cls} count={p.count} />
        ))}
        {urgent.length === 0 && <p className="uh-calm" data-testid="nothing-due">{totals.todo > 0 ? 'Nothing due today' : 'Nothing to do today'}</p>}
      </div>
      {totals.waiting > 0 && (
        <div className="uh-glass">
          <KeyNumber {...shared} filterKey={WAITING} label="With others" count={totals.waiting} testId="waiting-number" />
        </div>
      )}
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
