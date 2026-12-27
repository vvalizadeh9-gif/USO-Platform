import { useId } from 'react'
import Glyph from '../insights-kit/Glyph'

/** The error of a field in words, with an icon. */
export function FieldError({ id, role, children }) {
  if (!children) return null
  return <p className="wk-wrong" id={id} role={role}><Glyph name="warning" size={14} />{children}</p>
}

/**
 * One field of a form (UEP-82): the label above, the control, and the error in
 * words under it.
 *
 * @param {{ label: React.ReactNode, note?: string, error?: string, side?: React.ReactNode, id?: string, className?: string,
 *   children: (control: { id: string, 'aria-invalid'?: true, 'aria-describedby'?: string }) => React.ReactNode }} props
 *   note: a quiet word beside the label ("optional"). side: a link at the
 *   right end of the label's line. children: the control, given what ties it
 *   to its label and its error.
 */
export default function Field({ label, note, error, side, id: givenId, className = '', children }) {
  const made = useId()
  const id = givenId ?? made
  const errorId = `${id}-error`
  const tag = <label htmlFor={id}>{label}{note && <small> {note}</small>}</label>
  return (
    <div className={`wk-field ${className}`.trim()}>
      {side ? <div className="wk-split">{tag}{side}</div> : tag}
      {children({ id, ...(error ? { 'aria-invalid': true, 'aria-describedby': errorId } : {}) })}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  )
}

/** A line of text. Other props go to the input. */
export function TextField({ label, note, error, value, onChange, className, ...input }) {
  return (
    <Field label={label} note={note} error={error} className={className}>
      {(control) => <input type="text" autoComplete="off" {...input} {...control} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}

/** A few lines of text. Other props go to the text area. */
export function TextArea({ label, note, error, value, onChange, className, ...area }) {
  return (
    <Field label={label} note={note} error={error} className={className}>
      {(control) => <textarea {...area} {...control} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}
