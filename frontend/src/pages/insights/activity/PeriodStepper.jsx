import Glyph from '../../../components/insights-kit/Glyph'

/** The date with an arrow at each end. Its width is fixed, so the arrows
 * never move under the mouse. `onDay(null)` is today. */
export default function PeriodStepper({ unit, period, onDay }) {
  const step = (day) => onDay(day === period.today ? null : day)
  const arrow = (glyph, label, day) => (
    <button type="button" aria-label={label} title={label} disabled={!day} onClick={() => step(day)}><Glyph name={glyph} size={18} /></button>
  )
  return (
    <>
      {period && !period.current && <button type="button" className="act-today" onClick={() => onDay(null)}>Back to today</button>}
      <div className="act-when">
        {arrow('left', `Previous ${unit}`, period?.prev)}
        <output aria-live="polite">{period?.label}</output>
        {arrow('right', `Next ${unit}`, period?.next)}
      </div>
    </>
  )
}
