// The time gauge: how far through the period we are (not how much work is
// done). One text for a screen reader; the bar is decoration (UEP-43b).
import Icon from '../../../components/Icon'

export default function PeriodGauge({ gauge }) {
  const pct = gauge.pct ?? 0
  const label = `${gauge.title}, ${pct} percent of the period passed${gauge.left ? `, ${gauge.left}` : ''}`
  return (
    <div className="dbk-gauge" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
      aria-label={gauge.weekend ? gauge.title : label} data-testid="gauge">
      <Icon name="time" size={16} />
      <span className="dbk-gauge-title">{gauge.title}</span>
      {!gauge.weekend && (
        <>
          <span className="dbk-gauge-scale" aria-hidden="true">
            <span className="dbk-gauge-track">
              <span className="dbk-gauge-fill" style={{ transform: `scaleX(${gauge.fill})` }} />
              {gauge.ticks.map((x) => <i key={x} style={{ left: `${x * 100}%` }} />)}
            </span>
            <span className="dbk-gauge-ends"><span>{gauge.from}</span><span>{gauge.to}</span></span>
          </span>
          <span className="dbk-gauge-pct" aria-hidden="true">{pct}%</span>
          <span className="dbk-gauge-left" aria-hidden="true">{gauge.left}</span>
        </>
      )}
    </div>
  )
}
