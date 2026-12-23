import { useState } from 'react'
import { gregorianText } from '../../components/DateText'
import Glyph from '../../components/insights-kit/Glyph'
import { TextArea } from '../../components/work-kit/Field'
import WorkCard from '../../components/work-kit/WorkCard'
import { useReasons } from '../../lib/reasons'
import { CardBody, CardButtons, Choices, Note, SiteHead } from './CardParts'
import { Facts, Fa, RoundChip } from './cells'
import SsvReports from './SsvReports'
import { plural } from './words'

function OneTest({ test }) {
  return (
    <>
      <Facts facts={[
        ['Contractor', <Fa key="c">{test.contractor}</Fa>], ['Province', <Fa key="p">{test.province}</Fa>],
        ['Drive test', gregorianText(test.execution_date)], ['Technology', test.technologies.join(', ')],
      ]} />
      {test.round > 1 && test.contractor_comment && <Note icon="back" title="What changed"><Fa>{test.contractor_comment}</Fa></Note>}
      <SsvReports test={test} />
    </>
  )
}

function ManyTests({ tests, onDrop }) {
  return (
    <ul className="dta-reports">
      {tests.map((test) => (
        <li key={test.work_item_id}>
          <span className="dta-doc"><Glyph name="file" /></span>
          <span className="dta-two"><b>{test.site_code}</b><small>{plural(test.reports.length, 'SSV report')}</small></span>
          <button type="button" className="ik-round" aria-label={`Remove ${test.site_code}`} title="Remove" onClick={() => onDrop(test)}><Glyph name="close" /></button>
        </li>
      ))}
    </ul>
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
  const buttons = asking
    ? { back: { label: 'Back', onClick: () => setAsking(false) }, main: { label: one ? `Send back as round ${one.round + 1}` : 'Send back', disabled: !back.ready, busy, onClick: () => onSendBack(back.text) } }
    : { back: { label: 'Send back', disabled: busy, onClick: () => setAsking(true) }, main: { label: `Confirm ${one ? 'DT done' : `${tests.length} as DT done`}`, busy, onClick: onConfirm } }
  return (
    <WorkCard label="Drive test" className="dta-act is-tall" foot={!readOnly && <CardButtons {...buttons} />}
      head={one ? <SiteHead site={one} history><RoundChip site={one} round={one.round} /></SiteHead> : (
        <header className="dta-head"><h2>{tests.length} sites selected</h2><button type="button" className="wk-link is-end" onClick={onClear}>Clear</button></header>
      )}>
      <CardBody label="Details">
        {asking ? <><h3 className="dta-question">Why send {one ? 'it' : `these ${tests.length}`} back?</h3>{back.form}</>
          : one ? <OneTest test={one} /> : <ManyTests tests={tests} onDrop={onDrop} />}
      </CardBody>
    </WorkCard>
  )
}
