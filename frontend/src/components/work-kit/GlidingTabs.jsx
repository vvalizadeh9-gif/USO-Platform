import { useGlidingPill } from './useGlidingPill'
import '../../styles/work-kit.css'

/**
 * A few choices as words, with one highlight that glides to the chosen one
 * (UEP-82).
 *
 * @param {{ label: string, value: string, onChange: (value: string) => void,
 *   options: { value: string, label: React.ReactNode, className?: string }[],
 *   look?: 'band' | 'tray' | 'card' | 'line' | 'strip', className?: string }} props
 *   look: 'band' on the yellow title row, 'tray' on a grey tray in a form,
 *   'card' plain words inside a card, 'line' the views of a list, underlined, 'strip' the numbers of a list (NumberStrip).
 */
export default function GlidingTabs({ label, value, onChange, options, look = 'band', className = '' }) {
  const { ref, pillRef } = useGlidingPill(value)
  return (
    <div ref={ref} className={`wk-tabs is-${look} ${className}`.trim()} role="group" aria-label={label}>
      <i ref={pillRef} className="wk-pill" aria-hidden="true" />
      {options.map((option) => (
        <button key={option.value} type="button" className={option.className} aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}
