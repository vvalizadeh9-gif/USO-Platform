import Symbol from './Symbol'

/** The phone's own list to choose from.
 * @param {{ label: string, value: string, options: { value: string, label: string }[], onChange: (value: string) => void }} props */
export function Pick({ label, value, options, onChange }) {
  return (
    <span className="pn-pick">
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <Symbol name="down" size={16} />
    </span>
  )
}

/** Two or three words side by side; one is on. Same props as Pick. */
export function Words({ label, value, options, onChange }) {
  return (
    <div className="pn-seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  )
}

/** A choice with its name over it, in a sheet. Same props as Pick. */
export function Choose({ label, value, options, onChange }) {
  return (
    <label className="pn-choose">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

/** One step back or forward, with what is shown between. */
export function Stepper({ label, onBack, onNext, names = ['Earlier', 'Later'] }) {
  const arrow = (line, name, onClick) => (
    <button type="button" className="pn-round" aria-label={name} disabled={!onClick} onClick={onClick}><Symbol name={line} /></button>
  )
  return <div className="pn-tools is-step">{arrow('left', names[0], onBack)}<b aria-live="polite">{label}</b>{arrow('chevron', names[1], onNext)}</div>
}
