import DrawnTick from './DrawnTick'

/**
 * One numbered step of a form, always in view. The current one has the yellow
 * number, and the number turns into a tick when the step is done.
 *
 * @param {{ number: number, title: string, note?: string, state: 'now' | 'done' | 'later' | 'open', side?: React.ReactNode, children: React.ReactNode }} props
 */
export default function FormStep({ number, title, note, state, side, children }) {
  return (
    <div className={`wk-step is-${state}`}>
      <span className="wk-step-no" aria-hidden="true">{state === 'done' ? <DrawnTick size={14} /> : number}</span>
      <div className="wk-step-top">
        <h3>{title}{note && <small> {note}</small>}{state === 'done' && <span className="sr-only"> done</span>}</h3>
        {side}
      </div>
      <div className="wk-step-body">{children}</div>
    </div>
  )
}
