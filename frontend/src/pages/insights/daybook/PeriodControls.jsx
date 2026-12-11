// Day · Week · Month · Year · Custom, and the stepper (or the two dates) that
// moves through them (UEP-43b). The period's label comes from the server:
// English for day and week, Shamsi for month and year.
import Icon from '../../../components/Icon'
import { PERIODS } from './daybookModel'

export default function PeriodControls({ state, period, error, onPeriod, onStep, onRange }) {
  const custom = state.period === 'custom'
  return (
    <div className="dbk-period">
      <div className="dbk-seg" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" aria-pressed={state.period === p.key} onClick={() => onPeriod(p.key)}>
            {p.label}
          </button>
        ))}
      </div>
      {!custom && (
        <div className="dbk-step">
          <button type="button" aria-label="Previous period" disabled={!period?.prev} onClick={() => onStep(period.prev)}>
            <Icon name="chevron--left" size={16} />
          </button>
          <span className="dbk-step-label" dir={period?.rtl ? 'rtl' : 'ltr'} data-rtl={period?.rtl ? '' : undefined}>
            {period?.label}
          </span>
          <button type="button" aria-label="Next period" disabled={!period?.next} onClick={() => onStep(period.next)}>
            <Icon name="chevron--right" size={16} />
          </button>
        </div>
      )}
      {custom && (
        <div className="dbk-range">
          <label>From
            <input type="date" value={state.from ?? ''} onChange={(e) => onRange({ from: e.target.value || state.from })} />
          </label>
          <label>To
            <input type="date" value={state.to ?? ''} aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'dbk-range-error' : undefined}
              onChange={(e) => onRange({ to: e.target.value || state.to })} />
          </label>
          {error && <span id="dbk-range-error" role="alert" className="dbk-range-error">{error}</span>}
        </div>
      )}
    </div>
  )
}
