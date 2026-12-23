import { stepScale } from './chartMath'

/**
 * What we had, what came in, what went out, what is left. A total stands on
 * the ground, a change floats between two levels, and a thin line carries the
 * level to the next bar. A step with `onOpen` is a button.
 *
 * @param {{ steps: { key: string, tone: 'start'|'in'|'out'|'moved'|'now', name: string, from: number, to: number,
 *   text: string, onOpen?: () => void, title?: string }[] }} props
 */
export default function StepsChart({ steps }) {
  const { cut, y } = stepScale(steps)
  return (
    <div className="ik-steps" style={{ '--n': steps.length }}>
      {steps.map((step, i) => {
        const low = y(step.from)
        const level = y(step.tone === 'out' || step.tone === 'moved' ? step.from : step.to)
        const body = (
          <>
            <span className="ik-space">
              <i className={`is-${step.tone}${cut && !step.from && step.to > 0 ? ' is-cut' : ''}`} style={{ bottom: `${low}%`, height: `${y(step.to) - low}%`, '--i': i }}>
                <b>{step.text}</b>
              </i>
              {i < steps.length - 1 && <u style={{ bottom: `${level}%` }} />}
            </span>
            <span className="ik-mon">{step.name}</span>
          </>
        )
        return step.onOpen
          ? <button key={step.key} type="button" onClick={step.onOpen} title={step.title}>{body}</button>
          : <div key={step.key}>{body}</div>
      })}
    </div>
  )
}
