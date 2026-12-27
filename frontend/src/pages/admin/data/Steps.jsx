import Glyph from '../../../components/insights-kit/Glyph'
import { STEPS, isBusy, stepAt, stepText } from './intake'

/** How far the line after a step has filled, 0 to 1. */
const filled = (index, at, intake) => {
  if (index < at) return 1
  return index === at && intake.phase === 'send' ? intake.sent : 0
}

const stateOf = (index, at, phase) => {
  if (index < at) return 'is-past'
  if (index > at) return ''
  return isBusy(phase) ? 'is-now is-busy' : 'is-now'
}

/** Upload, Read, Compare, Bring in: where the file is. */
export default function Steps({ intake }) {
  const at = stepAt(intake.phase)
  return (
    <ol className="adm-card up-steps" aria-label="Steps">
      {STEPS.map(([icon, name], i) => (
        <li key={name} className={stateOf(i, at, intake.phase)} aria-current={i === at ? 'step' : undefined}>
          <span className="up-dot" aria-hidden="true"><Glyph name={i < at ? 'tick' : icon} size={22} /></span>
          <span className="up-words"><b>{name}</b><small>{stepText(i, intake)}</small></span>
          {i < STEPS.length - 1 && <span className="up-line" aria-hidden="true"><i style={{ transform: `scaleX(${filled(i, at, intake)})` }} /></span>}
        </li>
      ))}
    </ol>
  )
}
