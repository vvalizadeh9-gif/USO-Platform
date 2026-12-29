import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import { useDialogFocus } from '../../../components/useDialogFocus'
import { useLeave } from '../../../components/useLeave'
import { copyText } from '../../../lib/copyText'
import { initialsOf } from '../../../lib/initials'
import { landStyle } from './provinces'

/** The small parts every Admin page is made of (UEP-84). */

export const Face = ({ name, off = false, size = '' }) => <span className={`adm-face ${size} ${off ? 'is-off' : ''}`} aria-hidden="true">{initialsOf(name)}</span>
export const Go = (props) => <button type="button" className="adm-go" {...props} />
export const Quiet = ({ bad, ...props }) => <button type="button" className={`adm-quiet${bad ? ' is-bad' : ''}`} {...props} />
export const Link = ({ bad, ...props }) => <button type="button" className={`adm-link${bad ? ' is-bad' : ''}`} {...props} />
export const Switch = ({ label, on, onChange, disabled }) => <button type="button" className="adm-switch" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>

/** Closes on Escape or a press outside. */
function useAway(open, close) {
  const ref = useRef(null)
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open) return undefined
    const down = (e) => { if (!ref.current?.contains(e.target)) latest.current() }
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); latest.current() } }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key, true) }
  }, [open])
  return ref
}

/** A word in a sentence that can be changed. `options`: `[[key, name]]`. */
export function Pick({ label, value, options, onChange, empty = 'choose', disabled = false }) {
  const [open, setOpen] = useState(false)
  const ref = useAway(open, () => setOpen(false))
  const said = options.find(([key]) => key === value)?.[1]
  if (disabled) return <span className="adm-pick is-still">{said || empty}</span>
  return (
    <span className="adm-pick" ref={ref}>
      <button type="button" className={said ? '' : 'is-empty'} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${said || 'not chosen'}`} onClick={() => setOpen(!open)}>
        {said || empty}<Glyph name="chevron" size={16} />
      </button>
      {open && (
        <ul className="adm-menu" role="listbox" aria-label={label}>
          {options.map(([key, name]) => (
            <li key={key} role="presentation">
              <button type="button" role="option" aria-selected={key === value} onClick={() => { setOpen(false); onChange(key) }}>
                {name}{key === value && <Glyph name="tick" size={18} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}

export const MAX_DAYS = 365
export function Stepper({ label, value, was = value, onChange, disabled = false }) {
  return (
    <span className={`adm-step${was !== value ? ' is-changed' : ''}`} role="group" aria-label={label}>
      {!disabled && <button type="button" aria-label={`One day less for ${label}`} disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button>}
      <b aria-live="polite">{value}<small>{value === 1 ? 'day' : 'days'}</small></b>
      {!disabled && <button type="button" aria-label={`One day more for ${label}`} disabled={value >= MAX_DAYS} onClick={() => onChange(value + 1)}>+</button>}
    </span>
  )
}

/** Two answers to one line; `value` true is the first, null none yet. */
export function Either({ label, value, yes, no, onChange }) {
  return (
    <span className="adm-either" role="group" aria-label={label}>
      <button type="button" aria-pressed={value === true} onClick={() => onChange(true)}>{yes}</button>
      <button type="button" aria-pressed={value === false} onClick={() => onChange(false)}>{no}</button>
    </span>
  )
}

/** A panel over the page, from the right. */
export function Sheet({ label, onClose, children, foot }) {
  const ref = useRef(null)
  const { leaving, close } = useLeave(onClose)
  useDialogFocus(true, ref, close)
  return createPortal(
    <div className={`adm-app adm-scrim${leaving ? ' is-leaving' : ''}`} style={landStyle} onPointerDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <section className="adm-sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref}>
        <button type="button" className="adm-x" aria-label="Close" onClick={close}><Glyph name="close" size={20} /></button>
        <div className="adm-sheet-body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </section>
    </div>,
    document.body,
  )
}

/** A labelled text field. `big` in a sheet that asks for one thing. */
export function Line({ label, note, value, onChange, big, ...rest }) {
  const id = useId()
  return (
    <span className={`adm-line${big ? ' is-big' : ''}`}>
      <label htmlFor={id}>{label}{note && <small> {note}</small>}</label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" {...rest} />
    </span>
  )
}

export function Find({ label, placeholder, value, onChange, ...rest }) {
  return (
    <label className="adm-find">
      <Glyph name="search" size={18} />
      <input aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  )
}

/** A value to read out loud, with a copy button. */
export function Secret({ value }) {
  const ref = useRef(null)
  const [done, setDone] = useState(false)
  return (
    <p className="adm-secret" ref={ref}>
      <code>{value}</code>
      <Quiet onClick={() => copyText(value, ref.current).then(() => setDone(true), () => {})}><Glyph name={done ? 'tick' : 'copy'} size={18} />{done ? 'Copied' : 'Copy'}</Quiet>
    </p>
  )
}

/** A name that is changed in place, and saved when the field is left. */
export function NameInPlace({ label, value, onSave, disabled = false, max }) {
  const [text, setText] = useState(value)
  const [from, setFrom] = useState(value)
  if (from !== value) { setFrom(value); setText(value) }
  const keep = () => { const t = text.trim(); if (t && t !== value) onSave(t); else setText(value) }
  return (
    <input className="adm-name" aria-label={label} value={text} readOnly={disabled} maxLength={max} title={text} onChange={(e) => setText(e.target.value)} onBlur={disabled ? undefined : keep}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setText(value) }} />
  )
}

export const SaveBar = ({ children, onSave, onDiscard, disabled, busy }) => (
  <div className="adm-savebar" role="region" aria-label="Unsaved changes">
    <p>{children}</p><Quiet onClick={onDiscard} disabled={busy}>Discard</Quiet><Go disabled={disabled || busy} onClick={onSave}>{busy ? 'Saving' : 'Save'}</Go>
  </div>
)

/** The villages a file brings to a site and takes from it, one on each line. */
const Villages = ({ came, gone, kept }) => (
  <ul className={`adm-villages${kept ? ' is-kept' : ''}`}>
    {came.map((v) => <li key={v} className="is-new"><b aria-label="New">+</b>{v}</li>)}
    {gone.map((v) => <li key={v} className="is-gone"><b aria-label="Gone">−</b>{v}</li>)}
  </ul>
)

/** The sites where a file and UEP differ, each with an answer:
 * `[{ id, site, what, note, from, to, came, gone, take }]`. */
export function ChangeList({ rows, onTake }) {
  return (
    <ul className="adm-changes">
      {rows.map((c) => ({ ...c, hasVillages: Boolean(c.came?.length || c.gone?.length), side: (wins) => (c.take === null ? '' : wins ? 'is-in' : 'is-out') })).map(({ side, hasVillages, ...c }) => (
        <li key={c.id}>
          <b>{c.site}</b><span>{c.what}{c.note && !hasVillages && <small>{c.note}</small>}</span>
          {hasVillages ? <Villages came={c.came} gone={c.gone} kept={c.take === false} />
            : <span className="adm-swap"><em className={side(c.take === false)}>{c.from}</em><Glyph name="arrow" size={16} /><em className={side(c.take === true)}>{c.to}</em></span>}
          <Either label={`${c.site}, ${c.what}`} value={c.take} yes="Take" no="Keep ours" onChange={(take) => onTake(c.id, take)} />
        </li>
      ))}
    </ul>
  )
}
