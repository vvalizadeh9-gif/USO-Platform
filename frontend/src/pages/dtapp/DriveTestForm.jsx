import { useMemo, useRef, useState } from 'react'
import { TextArea } from '../../components/work-kit/Field'
import WorkCard from '../../components/work-kit/WorkCard'
import Glyph from '../../components/insights-kit/Glyph'
import { dtDateError, formatDtDate, parseDtDate, tehranDayOf, tehranTodayIso } from '../../lib/dtDate'
import { CardBody, CardButtons, Note, SiteHead } from './CardParts'
import { DueChip } from './DueChip'
import RepeatNote from './RepeatNote'
import { rowsSent, rowsToSend } from './reportRows'
import { ANSWERS, answerOf } from './sentAnswer'
import { useSaveFile } from './useSaveFile'
import { isGood } from './package/kpis'
import SendBar from './package/SendBar'
import SiteZip, { SentKpis } from './package/SiteZip'
import { reportsOf } from './package/useSitePackages'
import ZipHelp from './package/ZipHelp'
import ZipPicker from './package/ZipPicker'
import '../../styles/site-package.css'

export const EMPTY_FORM = Object.freeze({ date: '', comment: '', cannot: '' })
const LEAST_REASON = 3
const NO_VILLAGES = []
const ALL_TECHNOLOGIES = ['2G', '3G', '4G']
/** What is checked: what the site was asked for, or all three when that is not known. */
const technologiesOf = (row) => (row.requested_technologies?.length ? row.requested_technologies : ALL_TECHNOLOGIES)

/** Dropping a file anywhere on the card is dropping it on the form. */
function useDrop(onFile) {
  const [over, setOver] = useState(false)
  return {
    over,
    drop: {
      onDragOver: (e) => { e.preventDefault(); setOver(true) },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) },
      onDrop: (e) => { e.preventDefault(); setOver(false); const [file] = e.dataTransfer.files; if (file) onFile(file) },
    },
  }
}

function CannotTest({ row, value, busy, onChange, onBack, onGiveBack }) {
  return (
    <WorkCard label="Return this site" className="dta-act is-tall" head={<SiteHead site={row} history />}
      foot={<CardButtons back={{ label: 'Back', onClick: onBack }} main={{ label: 'Return the site', busy, disabled: value.trim().length < LEAST_REASON, onClick: () => onGiveBack(value.trim()) }} />}>
      <CardBody label="Reason">
        <TextArea label="Problem" rows={4} maxLength={1000} placeholder="Road blocked, site down, no access" value={value} onChange={onChange} />
        <p className="dta-quiet">The site leaves your list and goes back to the coordinator.</p>
      </CardBody>
    </WorkCard>
  )
}

/** One drive test: one ZIP for the site, the result of each village, its date,
 * and what changed when it was sent back. It is locked once sent. */
export default function DriveTestForm({ row, form, pack, packs, busy, onChange, onSend, onGiveBack }) {
  const [cannot, setCannot] = useState(false)
  const [help, setHelp] = useState(null)
  const picker = useRef(null)
  const today = useMemo(() => tehranTodayIso(), [])
  const villages = row.villages ?? NO_VILLAGES
  const rows = useMemo(() => rowsToSend(villages, reportsOf(row, pack), row.ssv_kept ?? NO_VILLAGES), [row, villages, pack])
  const again = row.status === 'sent_back'
  const dateError = dtDateError(form.date, { today, onAir: row.on_air_date })
  const passed = rows.length > 0 && rows.every(isGood)
  const add = (file) => { if (!busy) packs.add(row.work_item_id, file) }
  const { over, drop } = useDrop(add)
  const send = () => onSend({ execution_date: parseDtDate(form.date), comment: again ? form.comment.trim() : undefined })

  if (cannot) return <CannotTest row={row} value={form.cannot} busy={busy} onChange={(text) => onChange({ cannot: text })} onBack={() => setCannot(false)} onGiveBack={onGiveBack} />
  return (
    <div className="dta-drop" {...drop}>
      <WorkCard label="Drive test form" className={`dta-drive-card${over ? ' is-over' : ''}`}
        head={(
          <SiteHead site={row} history>
            <DueChip row={row} />
            <button type="button" className="wk-link dta-cannot" onClick={() => setCannot(true)}>Report a problem</button>
            <span className="sp-head-help">
              <button type="button" onClick={() => setHelp('steps')}><Glyph name="info" size={16} />Help</button>
            </span>
          </SiteHead>
        )}
        foot={(passed || busy) && <SendBar form={form} dateError={dateError} needsComment={again} today={today} isReady={passed} isSending={Boolean(busy)} onChange={onChange} onSend={send} />}>
        {again && row.sent_back_comment && <Note icon="back" title={`Sent back: ${row.sent_back_comment}`} />}
        {row.repeat_test && <RepeatNote again={row.repeat_test} />}
        <SiteZip site={row} pack={pack} rows={rows} technologies={technologiesOf(row)} isEditable={!busy} hasDate={!dateError}
          onChoose={() => picker.current.click()} onContinue={() => packs.resume(row.work_item_id)} onStop={() => packs.remove(row.work_item_id)} onHelp={() => setHelp('errors')} />
      </WorkCard>
      <ZipPicker ref={picker} onPick={add} />
      {help && <ZipHelp kind={help} site={row} onClose={() => setHelp(null)} />}
    </div>
  )
}

const FOOT_WORDS = { waiting: 'Waiting for approval. The reviewer can send it back.', approved: 'Approved. Nothing left to do here.', sent_back: 'Sent back. The site went back to To do.' }

/** The reviewer's answer and words, over the reports. */
function Answer({ row }) {
  const answer = answerOf(row)
  if (answer === 'waiting') return null
  const title = [`${ANSWERS[answer].name} by ${row.reviewed_by || 'MTN'}`, formatDtDate(tehranDayOf(row.reviewed_at))].join(', ')
  return <Note icon={answer === 'approved' ? 'tick' : 'back'} title={title}>{row.review_comment && <span dir="auto">{row.review_comment}</span>}</Note>
}

/** A drive test that was sent: its reports, and the answer once there is one. */
export function SentTest({ row }) {
  const rows = useMemo(() => rowsSent(row.villages ?? NO_VILLAGES, row.reports), [row])
  const save = useSaveFile()
  const openReport = (villageId) => {
    const report = row.reports.find((r) => r.village_id === villageId)
    save(`/drive-tests/evidence/${report.id}/download`, report.name)
  }
  return (
    <WorkCard label="Sent drive test" className="dta-drive-card" foot={<p>{FOOT_WORDS[answerOf(row)]}</p>}
      head={<SiteHead site={row} history><span className="dta-quiet">Tested {formatDtDate(row.execution_date)}, sent {formatDtDate(tehranDayOf(row.submitted_at))}</span></SiteHead>}>
      <Answer row={row} />
      <SentKpis rows={rows} technologies={technologiesOf(row)} onOpen={openReport} />
    </WorkCard>
  )
}
