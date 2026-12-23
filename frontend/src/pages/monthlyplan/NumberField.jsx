import Glyph from '../../components/insights-kit/Glyph'
import { MAX_COMMITTED, parseCount } from './planForm'

/**
 * A number of a plan: typed, or stepped with minus and plus, or with the arrow
 * keys (ten at a time with Shift).
 *
 * @param {{ value: string, onChange: (text: string) => void, label: string, step?: boolean }} props
 *   step: false leaves the two buttons out. Other props go to the input.
 */
export default function NumberField({ value, onChange, label, step = true, disabled, className = '', ...input }) {
  const now = parseCount(value)
  const move = (by) => onChange(String(Math.min(MAX_COMMITTED, Math.max(0, (now ?? 0) + by))))
  const onKeyDown = (e) => {
    const way = { ArrowUp: 1, ArrowDown: -1 }[e.key]
    if (!way || now === undefined) return
    e.preventDefault()
    move(way * (e.shiftKey ? 10 : 1))
  }
  const button = (glyph, name, by, off) => (
    <button type="button" aria-label={`${name}, ${label}`} title={name} disabled={disabled || off} onClick={() => move(by)}><Glyph name={glyph} size={16} /></button>
  )
  return (
    <span className={`pl-number${step ? '' : ' is-bare'} ${className}`.trim()}>
      {step && button('minus', 'One less', -1, !now)}
      <input type="text" inputMode="numeric" autoComplete="off" aria-label={label} disabled={disabled} {...input}
        value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />
      {step && button('plus', 'One more', 1, now === undefined || now >= MAX_COMMITTED)}
    </span>
  )
}
