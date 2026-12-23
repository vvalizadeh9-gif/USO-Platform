import Glyph from '../../components/insights-kit/Glyph'
import { APPROVED, REJECTED } from './villageModel'

const CHOICES = [[APPROVED, 'tick', 'Approved'], [REJECTED, 'close', 'Rejected']]

/** Approved or rejected, for one technology. `label` names it to a reader. */
export function TechPick({ label, tech, value, onPick }) {
  return (
    <span className="av-pick" role="group" aria-label={label}>
      {CHOICES.map(([result, icon, word]) => (
        <button key={result} type="button" className={`is-${result}`} aria-pressed={value === result} aria-label={`${tech} ${result}`} title={word}
          onClick={() => onPick(result)}>
          <Glyph name={icon} size={18} />
        </button>
      ))}
    </span>
  )
}

/** A technology that an earlier letter approved: nothing to pick. */
export const ApprovedBefore = ({ children }) => <span className="av-was"><Glyph name="tick" size={16} />{children}</span>
