// Return, at the bottom of the village inbox (UEP-32 §4.3): one required
// reason for every returned village, and a note (required for a reason that
// needs one, such as Other). The reasons are Admin › Reasons' (UEP-40).
import { useEffect, useRef, useState } from 'react'
import { formatNumber } from '../../lib/numbers'
import { useReasons } from '../../lib/reasons'

export default function ReturnPanel({ count, onSubmit, onCancel }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const first = useRef(null)
  const reasons = useReasons('validation-return')
  useEffect(() => { first.current?.focus() }, [])

  const noteRequired = Boolean(reasons.find((r) => r.label === reason)?.needs_note)
  const ready = Boolean(reason) && (!noteRequired || Boolean(note.trim()))

  const submit = (e) => {
    e.preventDefault()
    if (ready) onSubmit({ reason, note: note.trim() })
  }
  return (
    <form className="vx-return" onSubmit={submit} aria-label="Return villages">
      <div className="vx-return-fields">
        <label className="vx-field">
          <span className="vx-label">Return reason <span className="vx-req">*</span></span>
          <select ref={first} className="vx-select" value={reason} required onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason</option>
            {reasons.map((r) => <option key={r.id} value={r.label}>{r.label}</option>)}
          </select>
        </label>
        <label className="vx-field">
          <span className="vx-label">Note{noteRequired && <> <span className="vx-req">*</span></>}</span>
          <input className="vx-input" value={note} required={noteRequired} maxLength={1500} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div className="vx-return-foot">
        <span className="vx-return-text">{formatNumber(count)} {count === 1 ? 'village goes' : 'villages go'} back to the contractor</span>
        <button type="button" className="fr-btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="fr-btn vx-btn-return" disabled={!ready}>Return {formatNumber(count)}</button>
      </div>
    </form>
  )
}
