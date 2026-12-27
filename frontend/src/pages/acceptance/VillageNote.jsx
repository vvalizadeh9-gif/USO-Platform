import { useCallback, useId, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import Popover from '../../components/work-kit/Popover'
import { Fa } from './AcceptanceBits'

const wordsOf = ({ value, must }) => {
  if (value.trim()) return 'Change the comment'
  return must ? 'Add a comment, needed' : 'Add a comment'
}

/** The note itself. Escape, Ctrl Enter and Done close it; what is typed stays. */
function NoteBox({ name, value, must, onChange, onClose }) {
  const id = useId()
  const focusEnd = useCallback((el) => {
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [])
  const onKeyDown = (e) => {
    const isDone = e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))
    if (!isDone) return
    e.preventDefault()
    e.stopPropagation()
    onClose()
  }
  return (
    <div className="av-note" role="dialog" aria-labelledby={id} onKeyDown={onKeyDown}>
      <p id={id}><b>Comment on <Fa>{name}</Fa></b><small>{must ? 'needed' : 'optional'}</small></p>
      <textarea ref={focusEnd} rows={3} dir="auto" aria-label={`Comment on ${name}`} value={value} onChange={(e) => onChange(e.target.value)} />
      <div>
        {value.trim() && <button type="button" className="wk-link" onClick={() => onChange('')}>Clear</button>}
        <button type="button" className="ik-main-button" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}

/**
 * The comment of one village as an icon: an outline while it is empty, solid
 * once something is written, red when a rejected village still needs one.
 * @param {{ name: string, code: string, value: string, must: boolean, wrong: boolean, onChange: (text: string) => void }} props
 */
export default function VillageNote({ name, code, value, must, wrong, onChange }) {
  const buttonRef = useRef(null)
  const [open, setOpen] = useState(false)
  const isWritten = Boolean(value.trim())
  const words = wordsOf({ value, must })
  const close = () => { setOpen(false); buttonRef.current?.focus() }
  const look = [isWritten && 'is-written', must && !isWritten && 'is-needed', wrong && !isWritten && 'is-wrong'].filter(Boolean).join(' ')
  return (
    <>
      <button type="button" ref={buttonRef} className={`ik-icon-button av-say-one ${look}`.trim()} aria-haspopup="dialog" aria-expanded={open}
        aria-label={`${words}, ${code}`} title={isWritten ? value : words} onClick={() => setOpen(!open)}>
        <Glyph name={isWritten ? 'commentFill' : 'comment'} size={18} />
      </button>
      {open && (
        <Popover anchorRef={buttonRef} onClose={() => setOpen(false)}>
          <NoteBox name={name} value={value} must={must} onChange={onChange} onClose={close} />
        </Popover>
      )}
    </>
  )
}
