import { downloadEvidence } from './api'
import { LetterNo } from './AcceptanceBits'
import { countOf, plain, shortDay } from './words'

/** The mark of a step: ink for a start, then the statuses' own colours. */
const TONES = {
  dt: 'ink', submitted: 'wait', filed: 'wait', recovered: 'wait', rejected: 'bad', returned: 'bad',
  recovery_returned: 'bad', corrected: 'ink', approved: 'good', fixed: 'good', now: 'now',
}

function StepLetter({ letter }) {
  if (!letter?.no) return null
  return (
    <p>
      Letter <LetterNo no={letter.no} />
      {letter.evidence_id && (
        <button type="button" className="wk-link" onClick={() => downloadEvidence({ id: letter.evidence_id, filename: 'letter' }).catch(() => {})}>
          Download
        </button>
      )}
    </p>
  )
}

/** A value that was corrected: the old one struck out, then the new one. */
export const Change = ({ name, from, to }) => (
  <p className="av-change">
    {name}: {from && <><s dir="auto"><span className="sr-only">was </span>{from}</s>{' '}</>}<b dir="auto"><span className="sr-only">now </span>{to || 'removed'}</b>
  </p>
)

/**
 * What happened, oldest first, with the days between two steps.
 * @param {{ steps: { kind?: string, tone?: string, title: string, date: string, delta_days?: number | null,
 *   sub?: string | null, note?: string | null, letter?: object | null,
 *   changes?: { name: string, from: string, to: string }[] }[] }} props
 */
export default function Story({ steps }) {
  return (
    <ol className="av-story">
      {steps.map((step, i) => (
        <li key={`${step.kind}-${step.date}-${i}`}>
          <i className={`wk-key is-${step.tone ?? TONES[step.kind] ?? 'none'}`} />
          <div>
            <b>{plain(step.title)}</b>
            <span className="av-when">
              {step.kind === 'now' ? 'Today' : shortDay(step.date)}
              {i > 0 && step.delta_days > 0 && <small>{countOf(step.delta_days, 'day')} later</small>}
            </span>
            {step.sub && <p className="av-quiet">{plain(step.sub)}</p>}
            <StepLetter letter={step.letter} />
            {step.changes?.map((change) => <Change key={change.name} {...change} />)}
            {step.note && <p dir="auto">{step.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}
