/** A few choices, all shown as words; the chosen one is a solid ink pill.
 * `small` is the size inside a card. */
export default function WordSwitch({ label, options, value, onChange, small = false }) {
  return (
    <div className={`ik-words${small ? ' is-small' : ''}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}
