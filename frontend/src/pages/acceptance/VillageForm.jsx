import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import AskDialog from '../../components/work-kit/AskDialog'
import { FieldError, TextArea } from '../../components/work-kit/Field'
import FileField from '../../components/work-kit/FileField'
import GoButton from '../../components/work-kit/GoButton'
import GlidingTabs from '../../components/work-kit/GlidingTabs'
import StepPath from '../../components/work-kit/StepPath'
import { slideIn } from '../../components/work-kit/motion'
import { reducedMotion } from '../../lib/motionPreference'
import { detailMessage } from '../../lib/apiError'
import { PROOF_RULE } from '../../lib/letterFiles'
import { footLine, isCommentOnly, needsResult, partOfResult, problemLine, saveLabel } from './formModel'
import LastEvent from './LastEvent'
import LetterForm from './LetterForm'
import { OwnerChoice, ReasonChoice } from './ReasonFields'
import { letterSteps, uploadShare } from './stepModel'
import { useFirstWrong, useVillageForm } from './useVillageForm'
import { saveForm } from './saveForm'
import { ACT_NAMES, MTN, RECOVERY_STEPS, REJECTED, outcomeOf, openTechs, recoveryStep } from './villageModel'

/** How long the button shows its tick before the next village comes. */
const DONE_MS = 550

const HINTS = {
  owner: 'Comment, or why it changes',
  recover: 'What was fixed?',
  comment: 'Write a comment for everyone on this village',
}

/** Why it is rejected and who recovers it. */
function WhyFields({ book, edit }) {
  const { form, shown, setReason, put } = edit
  return (
    <>
      <ReasonChoice reasons={book.reasons} value={form.category} onChange={setReason} error={shown.category} />
      <OwnerChoice book={book} category={form.category} value={form.owner} onChange={(owner) => put({ owner })} error={shown.owner} />
    </>
  )
}

/** The fields of what the person does now. */
function ActFields({ book, edit }) {
  const { form, shown, files } = edit
  if (form.act === 'owner') return <WhyFields book={book} edit={edit} />
  if (form.act === 'recover') {
    return (
      <>
        <FileField label="File" button="Add a file" rule={PROOF_RULE} files={form.scans}
          onAdd={(list) => files.add(PROOF_RULE, list)} onRemove={(key) => files.remove(PROOF_RULE, key)} onRetry={(key) => files.retry(PROOF_RULE, key)} />
        <FieldError>{shown.files}</FieldError>
      </>
    )
  }
  return null
}

/** The question before a letter that leaves a technology open. */
function PartDialog({ part, authority, onYes, onNo }) {
  const left = part.left.join(', ')
  const has = part.left.length === 1 ? 'has' : 'have'
  const stays = part.left.length === 1 ? 'stays' : 'stay'
  return (
    <AskDialog title="Submit a part of the result?" text={`${left} ${has} no result in this letter and ${stays} waiting for ${authority}.`}
      yes={`Submit ${part.set.join(', ')}`} onYes={onYes} onNo={onNo} />
  )
}

/** What stops the save, else the next thing to do, else what the save will do.
 * Pressing the next thing brings the person to it. */
function FootLine({ wrong, share, next, foot, formRef }) {
  const text = wrong || (share !== null && `Uploading ${share}%`)
  if (text || !next) return <p role="status" className={wrong ? 'is-bad' : !text && foot.tone ? `is-${foot.tone}` : undefined}>{text || foot.text}</p>
  const go = () => formRef.current?.querySelector(`[data-field="${next.field}"] :is(input, textarea, button)`)?.focus()
  return <p role="status"><button type="button" key={next.field} className="wk-next" onClick={go}><small>Next</small>{next.text}</button></p>
}

/** The form slides sideways when the person goes to another act. */
function useActSlide(ref, acts, act) {
  const last = useRef(act)
  useLayoutEffect(() => {
    if (last.current === act) return
    slideIn(ref.current, { x: acts.indexOf(act) > acts.indexOf(last.current) ? 12 : -12 })
    last.current = act
  }, [ref, acts, act])
}

/**
 * What a person does with one village (UEP-82): change the reason and owner,
 * recover it, file a letter, or comment. Remount it for another village or
 * after a save (`key`), so it always starts clean.
 *
 * @param {{ authority: string, row: object, viewer: string, acts: string[], book: object, onDirty: (dirty: boolean) => void,
 *   onSaved: (done: { act: string, outcome: string, comment: boolean, form: object }) => Promise<void>,
 *   onFailed: (text: string) => void, onHistory: () => void, historyRef: React.RefObject<HTMLButtonElement> }} props
 */
export default function VillageForm({ authority, row, viewer, acts, book, onDirty, onSaved, onFailed, onHistory, historyRef }) {
  const edit = useVillageForm({ row, acts, book })
  const { form, shown, problems, changed } = edit
  const [state, setState] = useState('idle')
  const busy = state !== 'idle'
  const [asking, setAsking] = useState(false)
  const [tries, setTries] = useState(0)
  const formRef = useRef(null)
  useFirstWrong(formRef, tries)
  useActSlide(formRef, acts, form.act)
  useEffect(() => { onDirty(changed) }, [changed, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  const isLetter = form.act === 'letter'
  const part = partOfResult(form, row)
  const outcome = isLetter ? outcomeOf(form.picks, openTechs(row)) : 'none'

  const send = async (comment) => {
    setState('busy')
    try {
      await saveForm({ authority, row, form, comment, requestId: edit.requestId() })
      setState('done')
      if (!reducedMotion()) await new Promise((resolve) => { setTimeout(resolve, DONE_MS) })
      await onSaved({ act: form.act, outcome, comment, form })
    } catch (err) {
      edit.refuse(err)
      edit.tryNow()
      setTries((n) => n + 1)
      onFailed(detailMessage(err, 'Nothing was saved. Check your connection, then try again.'))
      setState('idle')
    }
  }
  const save = (onlyComment = false) => {
    if (busy) return
    edit.tryNow()
    if (onlyComment ? problems.comment : Object.keys(problems).length) { setTries((n) => n + 1); return }
    if (part && !onlyComment) setAsking(true)
    else send(onlyComment || isCommentOnly(form, row))
  }

  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter' || document.querySelector('[role="alertdialog"]')) return
      e.preventDefault()
      saveRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const step = recoveryStep(row)
  const foot = footLine(form, row, book, { landsDirectly: viewer === MTN })
  const wrong = problemLine(shown)
  const next = isLetter ? letterSteps(edit, row).next : null
  const share = uploadShare(form)
  return (
    <>
      <form ref={formRef} className={`wk-body${edit.drop.isOver ? ' is-over' : ''}`} noValidate {...edit.drop.bind}
        onSubmit={(e) => { e.preventDefault(); save() }}>
        <LastEvent row={row} short={outcome === REJECTED} onHistory={onHistory} historyRef={historyRef} />
        {step >= 0 && !(isLetter && step === 1) && <StepPath steps={RECOVERY_STEPS} at={step} />}
        {acts.length > 1 && (
          <GlidingTabs look="tray" label="What to do" value={form.act} onChange={edit.setAct}
            options={acts.map((act) => ({ value: act, label: ACT_NAMES[act] }))} />
        )}
        {isLetter ? <LetterForm row={row} book={book} edit={edit} /> : (
          <>
            <ActFields book={book} edit={edit} />
            <TextArea label="Comment" rows={2} placeholder={HINTS[form.act]} value={form.comment} error={shown.comment}
              onChange={(comment) => edit.put({ comment })} />
          </>
        )}
      </form>
      <footer className="wk-foot">
        <FootLine wrong={wrong} share={share} next={next} foot={foot} formRef={formRef} />
        {(form.act === 'recover' || (needsResult(form, row) && form.comment.trim())) && <button type="button" className="ik-second-button" disabled={busy} onClick={() => save(true)}>Save comment</button>}
        <GoButton label={saveLabel(form, row)} doneLabel={isLetter ? 'Submitted' : 'Saved'} state={state} filled={share !== null ? Math.min(.95, share / 100) : next?.filled ?? 1}
          disabled={share !== null || needsResult(form, row)} onClick={() => save()} />
      </footer>
      {asking && <PartDialog part={part} authority={authority} onNo={() => setAsking(false)} onYes={() => { setAsking(false); send(false) }} />}
    </>
  )
}
