import { useId, useMemo, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { FieldError } from '../../components/work-kit/Field'
import Popover from '../../components/work-kit/Popover'
import { suggestionsFor } from './letterModel'

const HINT = 'Site ID-village ID. Paste as many as you need, one per line, or two columns from Excel.'

function RefusedLine({ line, reason, onRemove }) {
  return (
    <span className="av-refused">
      <bdi>{line}</bdi><small>{reason}</small>
      <button type="button" aria-label={`Remove ${line}`} onClick={onRemove}><Glyph name="close" size={14} /></button>
    </span>
  )
}

function Suggestions({ id, options, at, anchorRef, onTake, onClose }) {
  return (
    <Popover anchorRef={anchorRef} onClose={onClose} className="ik-menu av-suggest">
      <ul role="listbox" id={id} aria-label="Sites and villages">
        {options.map((option, i) => (
          // The field keeps the keyboard, so a press must not take it.
          <li key={option.key} id={`${id}-${i}`} role="option" aria-selected={i === at} className={i === at ? 'is-at' : undefined}
            onPointerDown={(e) => e.preventDefault()} onClick={() => onTake(option)}>
            <b>{option.name}</b><small dir="auto">{option.hint}</small>
          </li>
        ))}
      </ul>
    </Popover>
  )
}

/**
 * The villages of a letter, typed or pasted as site ID-village ID (UEP-82).
 * A line that cannot be added stays in the box with the reason.
 *
 * @param {{ letter: object, villages: object[], error?: string, busy: boolean, inputRef: React.RefObject<HTMLInputElement>,
 *   onText: (text: string) => void, onRows: (rows: object[]) => void, onDropRefused: (line: string | null) => void }} props
 *   onDropRefused: null clears them all.
 */
export default function CodeBox({ letter, villages, error, busy, inputRef, onText, onRows, onDropRefused }) {
  const id = useId()
  const boxRef = useRef(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(-1)
  const options = useMemo(() => (open ? suggestionsFor(text, villages, letter) : []), [open, text, villages, letter])
  const listed = open && options.length > 0
  const { refused } = letter

  const show = () => { setOpen(true); setAt(-1) }
  const add = (lines) => { setText(''); setOpen(false); onText(lines) }
  const take = (option) => { setText(''); setAt(-1); onRows(option.rows) }
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!listed) show()
      else setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (options[at]) take(options[at])
      else if (text.trim()) add(text)
    } else if (e.key === 'Escape' && listed) {
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Backspace' && !text && refused.length) onDropRefused(refused.at(-1).line)
  }
  return (
    <div className="wk-field">
      <div className="wk-split">
        <label htmlFor={id}>Villages in the letter</label>
        {refused.length > 1 && <button type="button" className="wk-link" onClick={() => onDropRefused(null)}>Clear {refused.length} not added</button>}
      </div>
      <div ref={boxRef} className={`av-codes${error ? ' is-wrong' : ''}`} onClick={(e) => { if (e.target === boxRef.current) inputRef.current.focus() }}>
        {refused.map((r) => <RefusedLine key={r.line} {...r} onRemove={() => { onDropRefused(r.line); inputRef.current.focus() }} />)}
        <input id={id} ref={inputRef} type="text" role="combobox" aria-expanded={listed} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={listed && at >= 0 ? `${id}-list-${at}` : undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
          aria-invalid={error ? true : undefined} aria-busy={busy} autoComplete="off" placeholder="S1157-2316209" value={text}
          onChange={(e) => (/[,،;]$/.test(e.target.value) ? add(e.target.value) : (setText(e.target.value), show()))}
          onPaste={(e) => { e.preventDefault(); add(`${text}${e.clipboardData.getData('text')}`) }}
          onFocus={show} onClick={show} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
      <p className="av-hint" id={`${id}-hint`}>{HINT}</p>
      {listed && <Suggestions id={`${id}-list`} options={options} at={at} anchorRef={boxRef} onTake={take} onClose={() => setOpen(false)} />}
    </div>
  )
}
