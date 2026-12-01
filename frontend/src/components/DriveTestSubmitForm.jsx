import { useRef, useState } from 'react'
import { detailMessage } from '../lib/apiError'
import { dtDateError, parseDtDate, tehranTodayIso } from '../lib/dtDate'
import DriveTestDateField from './DriveTestDateField'
import Icon from './Icon'
import '../styles/work.css'
import '../styles/drive-test-form.css'

const NOT_SENT = "The drive test wasn't sent. Try again."

/**
 * The drive test, as the contractor sends it (UEP-34): the date, nothing else.
 * It starts empty. `children` sit above the field and scroll with it; `footer`
 * sits under Send, outside the form, so its own buttons never send.
 *
 * `onSubmit({ execution_date })` may throw; the reason shows under the field.
 */
export default function DriveTestSubmitForm({ onSubmit, onAirDate = null, children, footer }) {
  const [text, setText] = useState('')
  // When the problem is shown: after leaving the field, or after Send.
  const [checked, setChecked] = useState(false)
  const [refused, setRefused] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  const today = tehranTodayIso()
  const problem = dtDateError(text, { today, onAir: onAirDate })

  const change = (next) => {
    setText(next)
    setRefused('')
    setChecked(false)
  }

  const send = async (event) => {
    event.preventDefault()
    if (busy) return
    if (problem) {
      setChecked(true)
      inputRef.current?.focus()
      return
    }
    setBusy(true)
    try {
      await onSubmit({ execution_date: parseDtDate(text) })
    } catch (err) {
      setRefused(detailMessage(err, NOT_SENT))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="dtf">
      <form className="dtf-form" noValidate onSubmit={send}>
        <div className="dtf-body">
          {children}
          <DriveTestDateField
            text={text}
            onChange={change}
            onLeave={() => setChecked(Boolean(text.trim()))}
            error={refused || (checked ? problem : '')}
            today={today}
            onAir={onAirDate}
            inputRef={inputRef}
          />
        </div>
        <div className="dtf-send-row">
          <button type="submit" className="uw-btn uw-btn-primary dtf-send" disabled={busy}>
            {busy ? 'Sending…' : 'Send for approval'}
          </button>
          <p className="dtf-lock"><Icon name="locked" size={16} />Locked after sending</p>
        </div>
      </form>
      {footer && <div className="dtf-extra">{footer}</div>}
    </div>
  )
}
