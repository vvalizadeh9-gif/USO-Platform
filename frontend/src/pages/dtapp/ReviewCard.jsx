import { useMemo, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { TextArea } from '../../components/work-kit/Field'
import WorkCard from '../../components/work-kit/WorkCard'
import { useReasons } from '../../lib/reasons'
import { provinceName } from '../../lib/provinceNames'
import { CardBody, CardButtons, Choices, Note, SiteHead } from './CardParts'
import { Fa, RoundChip } from './cells'
import { resultOf, rowsSent } from './reportRows'
import ReviewResult from './review/ReviewResult'
import { useSaveFile } from './useSaveFile'
import { plural, shortDay } from './words'

const by = (name) => (name ? ` by ${name}` : '')

/** One test as the contractor sent it: every village, every KPI. */
function OneTest({ test, compact }) {
  const save = useSaveFile()
  const rows = useMemo(() => rowsSent(test.villages ?? [], test.reports), [test])
  const reportOf = (id) => test.reports.find((r) => r.village_id === id)
  return (
    <>
      {test.round > 1 && test.contractor_comment && <Note icon="back" title="What changed"><Fa>{test.contractor_comment}</Fa></Note>}
      <ReviewResult siteCode={test.site_code} rows={rows} technologies={test.technologies} compact={compact}
        onDownload={() => save(`/drive-tests/${test.drive_test_id}/result.xlsx`, `${test.site_code}_resolution-283.xlsx`)}
        onOpen={(id) => save(`/drive-tests/evidence/${reportOf(id).id}/download`, reportOf(id).name)}
        facts={[['Assigned', `${shortDay(test.assigned_at)}${by(test.assigned_by)}`], ['Tested', shortDay(test.execution_date)], ['Sent to us', test.submitted_at && shortDay(test.submitted_at)]]} />
    </>
  )
}

function ManyTests({ tests, onDrop }) {
  const results = tests.map(resultOf)
  const sum = (key) => results.reduce((all, r) => all + r[key], 0)
  const [passed, total, unchecked] = [sum('passed'), sum('total'), sum('unchecked')]
  return (
    <>
      <p className={`dta-sum ${unchecked || passed < total ? 'is-open' : 'is-good'}`}>
        <Glyph name={unchecked || passed < total ? 'warning' : 'tick'} size={20} />
        <span><b>{passed === total ? `All ${total}` : `${passed} of ${total}`} KPIs passed</b>{unchecked > 0 && `, ${plural(unchecked, 'report')} not checked`}</span>
      </p>
      <ul className="dta-reports">
      {tests.map((test, i) => (
        <li key={test.work_item_id}>
          <span className={`dta-doc ${results[i].unchecked || results[i].passed < results[i].total ? 'is-open' : 'is-good'}`}><Glyph name={results[i].unchecked || results[i].passed < results[i].total ? 'warning' : 'tick'} /></span>
          <span className="dta-two"><b>{test.site_code}</b><small>{results[i].passed} of {results[i].total} KPIs passed, {plural(test.villages.length, 'village')}{results[i].unchecked > 0 && `, ${results[i].unchecked} not checked`}</small></span>
          <button type="button" className="ik-round" aria-label={`Remove ${test.site_code}`} title="Remove" onClick={() => onDrop(test)}><Glyph name="close" /></button>
        </li>
      ))}
      </ul>
    </>
  )
}

/** The reason of a "Send back": one of the admin's, with a note where that
 * reason asks for one. */
function useSendBack() {
  const reasons = useReasons('dt-send-back')
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')
  const needsNote = Boolean(reasons.find((r) => r.label === label)?.needs_note)
  return {
    ready: Boolean(label) && (!needsNote || note.trim().length > 0),
    text: [label, needsNote && note.trim()].filter(Boolean).join(': '),
    form: (
      <>
        <Choices label="Reason" options={reasons.map((r) => r.label)} value={label} onChange={setLabel} />
        {needsNote && <TextArea label="What is wrong?" rows={3} maxLength={1000} value={note} onChange={setNote} />}
      </>
    ),
  }
}

/**
 * One drive test, or the ticked ones, and the decision (UEP-83): DT done, or
 * back to the contractor with a reason.
 */
export default function ReviewCard({ tests, readOnly = false, busy, onDrop, onClear, onConfirm, onSendBack }) {
  const [asking, setAsking] = useState(false)
  const back = useSendBack()
  const one = tests.length === 1 ? tests[0] : null
  // A result with a failed KPI is expected to go back.
  const isFailed = tests.map(resultOf).some((r) => r.passed < r.total)
  const buttons = asking
    ? { back: { label: 'Back', onClick: () => setAsking(false) }, main: { label: one ? `Send back as round ${one.round + 1}` : 'Send back', disabled: !back.ready, busy, onClick: () => onSendBack(back.text) } }
    : { back: { label: 'Send back', disabled: busy, onClick: () => setAsking(true) }, main: { label: `Confirm ${one ? '' : `${tests.length} as `}drive-tested`, busy, onClick: () => onConfirm() } }
  return (
    <WorkCard label="Drive test" className={one ? 'dta-drive-card is-review' : 'dta-act is-tall is-review'} foot={!readOnly && <CardButtons {...buttons} isBackMain={isFailed && !asking} />}
      head={one ? <SiteHead site={one} history><RoundChip site={one} round={one.round} /><span className="dta-quiet"><bdi>{one.contractor}</bdi>, {provinceName(one.province)}</span></SiteHead> : (
        <header className="dta-head"><h2>{tests.length} sites selected</h2><button type="button" className="wk-link is-end" onClick={onClear}>Clear</button></header>
      )}>
      {one && <OneTest test={one} compact={asking} />}
      {(asking || !one) && (
        <CardBody label="Details">
          {asking ? <><h3 className="dta-question">Why send {one ? 'it' : `these ${tests.length}`} back?</h3>{back.form}</> : <ManyTests tests={tests} onDrop={onDrop} />}
        </CardBody>
      )}
    </WorkCard>
  )
}
