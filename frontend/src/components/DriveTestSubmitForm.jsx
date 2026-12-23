import { useRef, useState } from 'react'
import { detailMessage } from '../lib/apiError'
import { dtDateError, parseDtDate, tehranTodayIso } from '../lib/dtDate'
import DriveTestDateField from './DriveTestDateField'
import Icon from './Icon'
import { useReportUploads } from './report-check/useReportUploads'
import SsvUpload from './SsvUpload'
import { missingReports } from '../lib/villageReport'
import '../styles/work.css'
import '../styles/drive-test-form.css'

const NOT_SENT = "The drive test wasn't sent. Try again."
export const COMMENT_REQUIRED = 'Say what you changed before sending it again.'
const COMMENT_MAX = 1000

/**
 * The drive test, as the contractor sends it (UEP-34): the date, nothing else.
 * It starts empty. `children` sit above the field and scroll with it; `footer`
 * sits under Send, outside the form, so its own buttons never send.
 *
 * `needsComment` (UEP-40): the site was sent back, so a required "What did you
 * change?" box sits under the date. A first submission stays date-only.
 *
 * `villages` (UEP-52): the site's villages, each needing an SSV report that
 * passed Resolution 283 (UEP-85) before Send unlocks. `readyReports` are the
 * ones uploaded already, `keptVillageIds` those whose report from an earlier
 * round stands.
 *
 * `onSubmit({ execution_date, comment? })` may throw; the reason shows
 * under the date field.
 */
export default function DriveTestSubmitForm({ workItemId, onSubmit, onAirDate = null, needsComment = false, villages = [], readyReports, keptVillageIds = [], children, footer }) {
  const [text, setText] = useState('')
  const [comment, setComment] = useState('')
  const [commentChecked, setCommentChecked] = useState(false)
  const commentRef = useRef(null)
  // When the problem is shown: after leaving the field, or after Send.
  const [checked, setChecked] = useState(false)
  const [refused, setRefused] = useState('')
  const [busy, setBusy] = useState(false)
  const uploads = useReportUploads()
  const reports = uploads.of(workItemId, readyReports)
  const inputRef = useRef(null)
  const today = tehranTodayIso()
  const problem = dtDateError(text, { today, onAir: onAirDate })
  const commentProblem = needsComment && !comment.trim() ? COMMENT_REQUIRED : ''
  const lacking = missingReports(villages, reports, keptVillageIds)

  const change = (next) => {
    setText(next)
    setRefused('')
    setChecked(false)
  }

  const send = async (event) => {
    event.preventDefault()
    if (busy || lacking.length) return
    if (problem || commentProblem) {
      setChecked(Boolean(problem))
      setCommentChecked(Boolean(commentProblem))
      ;(problem ? inputRef : commentRef).current?.focus()
      return
    }
    setBusy(true)
    try {
      await onSubmit({
        execution_date: parseDtDate(text),
        ...(needsComment ? { comment: comment.trim() } : {}),
      })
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
          {villages.length > 0 && <SsvUpload villages={villages} reports={reports} kept={keptVillageIds}
            onAdd={(id, file) => uploads.add(workItemId, id, file)} onRemove={(id, report) => uploads.remove(workItemId, id, report)} />}
          {needsComment && (
            <div className="dtf-comment">
              <label className="dtd-label" htmlFor="dt-comment">
                What did you change?<span className="fr-req" aria-hidden="true"> *</span>
              </label>
              <textarea
                id="dt-comment"
                ref={commentRef}
                className={`dtf-textarea ${commentChecked && commentProblem ? 'is-invalid' : ''}`.trim()}
                rows={3}
                maxLength={COMMENT_MAX}
                value={comment}
                aria-required="true"
                aria-invalid={Boolean(commentChecked && commentProblem)}
                aria-describedby={commentChecked && commentProblem ? 'dt-comment-msg' : undefined}
                onChange={(e) => {
                  setComment(e.target.value)
                  setCommentChecked(false)
                }}
                onBlur={() => setCommentChecked(true)}
              />
              <div id="dt-comment-msg" className="dtd-error" role="alert">{commentChecked ? commentProblem : ''}</div>
            </div>
          )}
        </div>
        <div className="dtf-send-row">
          <button type="submit" className="uw-btn uw-btn-primary dtf-send" disabled={busy || lacking.length > 0}>
            {busy ? 'Sending…' : 'Send for approval'}
          </button>
          {lacking.length > 0 && (
            <p className="dtf-hint" role="status">
              A report that passes Resolution 283 is needed for {lacking.length} {lacking.length === 1 ? 'village' : 'villages'} to send
            </p>
          )}
          <p className="dtf-lock"><Icon name="locked" size={16} />Locked after sending</p>
        </div>
      </form>
      {footer && <div className="dtf-extra">{footer}</div>}
    </div>
  )
}
