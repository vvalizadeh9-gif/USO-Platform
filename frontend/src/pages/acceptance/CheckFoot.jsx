import { useEffect, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { TextField } from '../../components/work-kit/Field'
import PickField from '../../components/work-kit/PickField'
import { useReasons } from '../../lib/reasons'
import { RECOVERY_REASONS, changeProblems, returnProblems, withNote } from './checkModel'
import { ownerOptions } from './reasonModel'
import { LetterNo } from './AcceptanceBits'
import { useFirstWrong } from './useVillageForm'
import { villages } from './words'

/** A small form in the foot of the list: its fields, one line and two buttons.
 * Escape and Cancel close it. */
function FootForm({ problems, line, yes, busy, onYes, onCancel, children }) {
  const ref = useRef(null)
  const [tries, setTries] = useState(0)
  useFirstWrong(ref, tries)
  useEffect(() => { ref.current?.querySelector('button, input')?.focus() }, [])
  const wrong = tries ? problems : {}
  const submit = (e) => {
    e.preventDefault()
    if (Object.keys(problems).length) setTries((n) => n + 1)
    else onYes()
  }
  return (
    <form ref={ref} className="wk-foot av-foot-form wk-enter" noValidate onSubmit={submit}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }}>
      <div className="wk-pair">{children(wrong)}</div>
      <div className="wk-split">
        <p>{line}</p>
        <button type="button" className="ik-second-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="ik-main-button" disabled={busy}>{yes}</button>
      </div>
    </form>
  )
}

/** Why villages go back, from the list that fits them. */
export function BackForm({ rows, onSend, onCancel }) {
  const letterReasons = useReasons('validation-return')
  const isRecovery = rows[0].isRecovery
  const reasons = isRecovery ? RECOVERY_REASONS : letterReasons
  const [back, setBack] = useState({ reason: '', note: '' })
  const mustNote = reasons.find((r) => r.label === back.reason)?.needs_note
  return (
    <FootForm problems={returnProblems(back, reasons)} onCancel={onCancel} onYes={() => onSend(withNote(back.reason, back.note))}
      line={isRecovery ? 'Back to the owner' : 'Back to the contractor'} yes={`${isRecovery ? 'Send back' : 'Return'} ${villages(rows.length)}`}>
      {(wrong) => (
        <>
          <PickField label="Why do they go back?" placeholder="Pick a reason" options={reasons.map(({ label }) => ({ value: label, label }))}
            value={back.reason} error={wrong.reason} onChange={(reason) => setBack({ ...back, reason })} />
          <TextField label="Note" note={mustNote ? undefined : 'optional'} value={back.note} error={wrong.note} onChange={(note) => setBack({ ...back, note })} />
        </>
      )}
    </FootForm>
  )
}

/** Another reason or owner than the contractor's, kept until the confirm. */
export function ChangeForm({ row, book, onKeep, onCancel }) {
  const [change, setChange] = useState({ category: row.category ?? '', owner: row.owner ?? '', note: '' })
  const { category, owner, note } = change
  return (
    <FootForm problems={changeProblems(change, book)} onCancel={onCancel} line="Confirm the village to approve the owner" yes="Save change"
      onYes={() => onKeep({ category, owner, reason: book.label(category), ownerName: book.ownerName(owner), ...(note.trim() ? { comment: note.trim() } : {}) })}>
      {(wrong) => (
        <>
          <PickField label="Why rejected" placeholder="Pick a reason" options={book.reasons.map(({ code, label, owner: name }) => ({ value: code, label, hint: name ?? '' }))}
            value={category} error={wrong.category} onChange={(code) => setChange({ ...change, category: code, owner: book.ownerFor(code) })} />
          <PickField label="Owner" placeholder="Pick an owner" options={ownerOptions(book)} value={owner} error={wrong.owner} onChange={(role) => setChange({ ...change, owner: role })} />
          <TextField className="av-wide" label="Comment" note={book.needsWords(category, owner) ? undefined : 'optional'} value={note} error={wrong.note}
            onChange={(text) => setChange({ ...change, note: text })} />
        </>
      )}
    </FootForm>
  )
}

/** One comment on the ticked villages, or on the whole letter. */
export function CommentForm({ rows, busy, onSave, onCancel }) {
  const [note, setNote] = useState('')
  return (
    <FootForm problems={note.trim() ? {} : { note: 'Write the comment.' }} busy={busy} onCancel={onCancel} onYes={() => onSave(note.trim())}
      line={`On ${villages(rows.length)}`} yes="Save comment">
      {(wrong) => <TextField className="av-wide" label="Comment" value={note} error={wrong.note} onChange={setNote} />}
    </FootForm>
  )
}

/** What the buttons act on, and the buttons. */
export function DecideBar({ rows, ticked, letter, narrowed, on }) {
  const { isRecovery } = rows[0]
  const all = narrowed ? 'Listed villages' : 'All'
  return (
    <footer className="wk-foot">
      <p aria-live="polite">
        {ticked && <><b>{villages(rows.length)}</b> selected <button type="button" className="wk-link" onClick={on.untick}>Clear</button></>}
        {!ticked && (letter ? <>{all} of letter <LetterNo no={letter.number} /></> : narrowed ? 'Listed recovered villages' : 'All recovered villages')}
      </p>
      <button type="button" className="ik-icon-button av-say" aria-label="Comment" title="Comment" onClick={() => on.askComment(rows)}><Glyph name="comment" /></button>
      <button type="button" className="ik-second-button" onClick={() => on.askBack(rows)}>{isRecovery ? 'Send back' : 'Return'}</button>
      <button type="button" className="ik-main-button" aria-keyshortcuts="C" onClick={() => on.confirm(rows)}>{isRecovery ? 'Approve' : 'Confirm'} {villages(rows.length)}</button>
    </footer>
  )
}
