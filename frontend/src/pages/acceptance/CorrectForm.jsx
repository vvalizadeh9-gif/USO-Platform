import { useMemo, useRef, useState } from 'react'
import { TextArea, TextField } from '../../components/work-kit/Field'
import ShamsiDateField from '../../components/work-kit/ShamsiDateField'
import { detailMessage } from '../../lib/apiError'
import { tehranTodayIso } from '../../lib/dtDate'
import { toLatinDigits } from '../../lib/persianDigits'
import { newRequestId } from '../../lib/requestId'
import { sendCorrection } from './api'
import { blankCorrection, correctionBody, correctionLine, correctionProblems, isTouched } from './correctModel'
import { problemLine, serverProblems } from './formModel'
import { OwnerChoice, ReasonChoice } from './ReasonFields'
import { TechPick } from './TechPick'
import { useFirstWrong } from './useVillageForm'
import { hasRejection } from './villageModel'

/** The result of every technology: an approved one may change here too. */
function Results({ picks, onPick }) {
  return (
    <div className="wk-field">
      <span className="wk-label">Result in the letter</span>
      <div className="av-picks">
        {Object.entries(picks).map(([tech, result]) => (
          <div key={tech}><b>{tech}</b><TechPick tech={tech} label={`${tech} result`} value={result} onPick={(next) => onPick(tech, next)} /></div>
        ))}
      </div>
    </div>
  )
}

/**
 * A confirmed result, corrected by the PM or the province's coordinator. It
 * takes effect at once; the reason is asked and the old values stay in the
 * history.
 * @param {{ filing: object, book: object, onDirty: (dirty: boolean) => void, onCancel: () => void,
 *   onSaved: () => Promise<void>, onFailed: (text: string) => void }} props
 */
export default function CorrectForm({ filing, book, onDirty, onCancel, onSaved, onFailed }) {
  const was = useMemo(() => blankCorrection(filing), [filing])
  const [form, setForm] = useState(was)
  const [tries, setTries] = useState(0)
  const [refused, setRefused] = useState({})
  const [busy, setBusy] = useState(false)
  const formRef = useRef(null)
  const requestId = useRef(newRequestId())
  const today = useMemo(() => tehranTodayIso(), [])
  useFirstWrong(formRef, tries)

  const put = (patch) => {
    const next = { ...form, ...patch }
    requestId.current = newRequestId()
    setRefused({})
    setForm(next)
    onDirty(isTouched(next, was))
  }
  const problems = correctionProblems(form, was, today)
  const shown = tries ? { ...problems, ...refused } : refused
  const save = async (e) => {
    e.preventDefault()
    if (busy) return
    if (Object.keys(problems).length) { setTries((n) => n + 1); return }
    setBusy(true)
    try {
      await sendCorrection(filing.submission_id, correctionBody(form, requestId.current))
      await onSaved()
    } catch (err) {
      setRefused(serverProblems(err))
      setTries((n) => n + 1)
      setBusy(false)
      onFailed(detailMessage(err, 'Nothing was saved. Check your connection, then try again.'))
    }
  }
  const line = correctionLine(form, was)
  const wrong = problemLine(shown)
  const isRejected = hasRejection(form.picks)
  return (
    <form ref={formRef} className="av-form" noValidate onSubmit={save}>
      <div className="wk-body">
        <Results picks={form.picks} onPick={(tech, result) => put({ picks: { ...form.picks, [tech]: result } })} />
        {isRejected && (
          <>
            <ReasonChoice reasons={book.reasons} value={form.category} error={shown.category} onChange={(category) => put({ category, owner: book.ownerFor(category) })} />
            <OwnerChoice book={book} category={form.category} value={form.owner} error={shown.owner} onChange={(owner) => put({ owner })} />
          </>
        )}
        <div className="wk-pair">
          <TextField label="Letter number" value={form.no} error={shown.no} onChange={(no) => put({ no: toLatinDigits(no) })} />
          <ShamsiDateField label="Letter date" value={form.date} error={shown.date} onChange={(date) => put({ date })} />
        </div>
        <TextArea label="Comment" note={isRejected ? undefined : 'optional'} rows={2} dir="auto" value={form.comment} error={shown.comment} onChange={(comment) => put({ comment })} />
        <TextArea label="Why is it corrected?" rows={2} dir="auto" placeholder="Stays in the history with your name" value={form.reason} error={shown.reason} onChange={(reason) => put({ reason })} />
      </div>
      <footer className="wk-foot">
        <p role="status" className={wrong ? 'is-bad' : line.tone && `is-${line.tone}`}>{wrong || line.text}</p>
        <button type="button" className="ik-second-button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="submit" className="ik-main-button" disabled={busy}>{busy ? 'Saving' : 'Save correction'}</button>
      </footer>
    </form>
  )
}
