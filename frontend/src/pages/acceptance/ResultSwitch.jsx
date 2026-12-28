import Glyph from '../../components/insights-kit/Glyph'
import DrawnTick from '../../components/work-kit/DrawnTick'
import { APPROVED, REJECTED } from './villageModel'

/** Approved or rejected for one technology: a coloured key that glides to the
 * answer. `at` is its place in the list, so that "All approved" runs down. */
export default function ResultSwitch({ tech, value, at, onPick }) {
  const choices = [[APPROVED, 'Approved', 'tick'], [REJECTED, 'Rejected', 'close']]
  return (
    <span className={`av-switch is-${value ?? 'open'}`} role="group" aria-label={`${tech} result`} style={{ '--at': at }}>
      <i className="av-key" aria-hidden="true" />
      {choices.map(([result, word, icon]) => (
        <button key={result} type="button" aria-pressed={value === result} aria-label={`${tech} ${result}`} onClick={() => onPick(result)}>
          {value === result && result === APPROVED ? <DrawnTick size={16} /> : <Glyph name={icon} size={14} />}<span>{word}</span>
        </button>
      ))}
    </span>
  )
}
