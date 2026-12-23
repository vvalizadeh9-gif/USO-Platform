/** Where something stands on its way: the steps by name, the current one in
 * bold, the line filled up to it. @param {{ steps: string[], at: number }} props */
export default function StepPath({ steps, at }) {
  return (
    <div className="wk-path" role="img" aria-label={`Step ${at + 1} of ${steps.length}: ${steps[at]}`}
      style={{ '--steps': steps.length, '--at': at }}>
      <u><i /></u>
      {steps.map((name, i) => (
        <span key={name} className={i < at ? 'is-done' : i === at ? 'is-now' : undefined}><b />{name}</span>
      ))}
    </div>
  )
}
