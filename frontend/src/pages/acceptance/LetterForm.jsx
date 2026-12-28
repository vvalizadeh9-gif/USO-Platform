import { useRef, useState } from 'react'
import { FieldError, TextArea, TextField } from '../../components/work-kit/Field'
import FileField from '../../components/work-kit/FileField'
import DrawnTick from '../../components/work-kit/DrawnTick'
import FormStep from '../../components/work-kit/FormStep'
import ShamsiDateField from '../../components/work-kit/ShamsiDateField'
import Glyph from '../../components/insights-kit/Glyph'
import { ATTACHMENT_RULE, SCAN_RULE } from '../../lib/letterFiles'
import { toLatinDigits } from '../../lib/persianDigits'
import { OwnerChoice, ReasonChoice } from './ReasonFields'
import { EXTRAS, LETTER, RESULT, letterSteps } from './stepModel'
import ResultSwitch from './ResultSwitch'
import { ApprovedBefore } from './TechPick'
import { APPROVED, REJECTED, allApproved, openTechs, outcomeOf, togglePick } from './villageModel'

/** The result of every technology, as the letter gives it. */
function Results({ row, picks, onPicks }) {
  return row.techs.map(({ tech, state }, at) => (
    <div key={tech} className="av-result" data-field={`pick-${tech}`}>
      <b>{tech}</b>
      {state === APPROVED
        ? <ApprovedBefore>Approved before</ApprovedBefore>
        : <ResultSwitch tech={tech} at={at} value={picks[tech]} onPick={(result) => onPicks((old) => togglePick(old, tech, result))} />}
    </div>
  ))
}

/** A letter for one village in three steps: its result, the letter, and what goes with it. */
export default function LetterForm({ row, book, edit }) {
  const { form, shown, files } = edit
  const ref = useRef(null)
  const { at, done, isOptional } = letterSteps(edit, row)
  const isRejected = outcomeOf(form.picks, openTechs(row)) === REJECTED
  const stateOf = (step) => (done[step] ? 'done' : step === at ? 'now' : step > at ? 'later' : 'open')
  const isAll = outcomeOf(form.picks, openTechs(row)) === APPROVED
  // One after the other down the list, then on to the letter.
  const [isRunning, setRunning] = useState(false)
  const approveAll = () => {
    setRunning(true)
    edit.setPicks(allApproved(row))
    ref.current?.querySelector('[data-field="no"] input')?.focus({ preventScroll: true })
  }
  return (
    <div ref={ref} className={`wk-steps${isRunning ? ' is-running' : ''}`}>
      <FormStep number={1} title="Result" state={stateOf(RESULT)}
        side={<button type="button" className="av-all" aria-pressed={isAll} onClick={approveAll}>{isAll ? <DrawnTick size={14} /> : <Glyph name="tick" size={14} />}All approved</button>}>
        <Results row={row} picks={form.picks} onPicks={(next) => { setRunning(false); edit.setPicks(next) }} />
        {isRejected && (
          <>
            <div data-field="reason"><ReasonChoice reasons={book.reasons} value={form.category} onChange={edit.setReason} error={shown.category} /></div>
            <div data-field="owner"><OwnerChoice book={book} category={form.category} value={form.owner} onChange={(owner) => edit.put({ owner })} error={shown.owner} /></div>
          </>
        )}
      </FormStep>
      <FormStep number={2} title="The letter" state={stateOf(LETTER)}>
        <div className="wk-pair">
          <div data-field="no"><TextField label="Letter number" value={form.no} error={shown.no} onChange={(no) => edit.put({ no: toLatinDigits(no) })} /></div>
          <div data-field="date"><ShamsiDateField label="Letter date" value={form.date} error={shown.date} onChange={(date) => edit.put({ date })} /></div>
        </div>
      </FormStep>
      <FormStep number={3} title="Files and comment" note={isRejected ? undefined : 'optional'} state={stateOf(EXTRAS)}>
        <div className="wk-pair av-files">
          <FileField label="Letter scan" button="Add scan" hint="PDF or JPG" rule={SCAN_RULE} files={form.scans}
            onAdd={(list) => files.add(SCAN_RULE, list)} onRemove={(key) => files.remove(SCAN_RULE, key)} onRetry={(key) => files.retry(SCAN_RULE, key)} />
          <FileField label="Villages file" button="Add list" hint="Excel or ZIP" rule={ATTACHMENT_RULE} files={form.attachments}
            onAdd={(list) => files.add(ATTACHMENT_RULE, list)} onRemove={(key) => files.remove(ATTACHMENT_RULE, key)} onRetry={(key) => files.retry(ATTACHMENT_RULE, key)} />
        </div>
        <FieldError>{shown.files}</FieldError>
        <div data-field="comment">
          <TextArea label="Comment" note={isOptional ? 'optional' : undefined} rows={2} placeholder={isRejected ? 'Why did they reject it?' : 'Anything the others should know'}
            value={form.comment} error={shown.comment} onChange={(comment) => edit.put({ comment })} />
        </div>
      </FormStep>
    </div>
  )
}
