import { useMemo, useRef, useState } from 'react'
import DateField from '../../components/work-kit/DateField'
import { TextArea } from '../../components/work-kit/Field'
import ReportRoute from '../../components/report-check/ReportRoute'
import WorkCard from '../../components/work-kit/WorkCard'
import { REPORT_ACCEPT, matchFiles, missingReports } from '../../lib/villageReport'
import { dtDateError, formatDtDate, parseDtDate, tehranDayOf, tehranTodayIso } from '../../lib/dtDate'
import { CardBody, CardButtons, Note, SiteHead } from './CardParts'
import { DueChip } from './DueChip'
import { rowsSent, rowsToSend } from './reportRows'
import { ANSWERS, answerOf } from './sentAnswer'
import { useSaveFile } from './useSaveFile'
import { plural } from './words'
import WhichVillage from './WhichVillage'

export const EMPTY_FORM = Object.freeze({ date: '', comment: '', cannot: '' })
const LEAST_REASON = 3
const NO_VILLAGES = []
const ALL_TECHNOLOGIES = ['2G', '3G', '4G']
/** What is checked: what the site was asked for, or all three when that is not known. */
const technologiesOf = (row) => (row.requested_technologies?.length ? row.requested_technologies : ALL_TECHNOLOGIES)
const listed = (words) => words.join(', ').replace(/, ([^,]*)$/, ' and $1')

/** Dropping files anywhere on the card is dropping them on the form. */
function useDrop(onFiles) {
  const [over, setOver] = useState(false)
  return {
    over,
    drop: {
      onDragOver: (e) => { e.preventDefault(); setOver(true) },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) },
      onDrop: (e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]) },
    },
  }
}

function CannotTest({ row, value, busy, onChange, onBack, onGiveBack }) {
  return (
    <WorkCard label="Return this site" className="dta-act is-tall" head={<SiteHead site={row} history />}
      foot={<CardButtons back={{ label: 'Back', onClick: onBack }} main={{ label: 'Return the site', busy, disabled: value.trim().length < LEAST_REASON, onClick: () => onGiveBack(value.trim()) }} />}>
      <CardBody label="Reason">
        <TextArea label="Why can't you test this site?" rows={4} maxLength={1000} placeholder="Road blocked, site down, no access" value={value} onChange={onChange} />
        <p className="dta-quiet">The site leaves your list and goes back to the coordinator.</p>
      </CardBody>
    </WorkCard>
  )
}

/** One drive test: one SSV report for each village with its result, its
 * date, and what changed when it was sent back. It is locked once sent. */
export default function DriveTestForm({ row, form, reports, busy, onChange, onAddReport, onRemoveReport, onRetryReport, onSend, onGiveBack }) {
  const [cannot, setCannot] = useState(false)
  /** Files without a village ID in their name, asked about one by one. */
  const [unplaced, setUnplaced] = useState([])
  const today = useMemo(() => tehranTodayIso(), [])
  const villages = row.villages ?? NO_VILLAGES
  const kept = row.ssv_kept ?? NO_VILLAGES
  const again = row.status === 'sent_back'
  const dateError = dtDateError(form.date, { today, onAir: row.on_air_date })
  const missing = missingReports(villages, reports, kept).length
  const needed = [dateError && 'date', missing > 0 && plural(missing, 'passed report'), again && !form.comment.trim() && 'comment'].filter(Boolean)

  const addFiles = (files, village) => {
    const { matched, lost } = matchFiles(villages, files, village)
    matched.forEach(([id, file]) => onAddReport(id, file))
    if (lost.length) setUnplaced((old) => [...old, ...lost])
  }
  const placeNext = (id) => {
    if (id) onAddReport(id, unplaced[0])
    setUnplaced((old) => old.slice(1))
  }
  const { over, drop } = useDrop(addFiles)
  const send = () => onSend({
    execution_date: parseDtDate(form.date),
    comment: again ? form.comment.trim() : undefined,
  })

  const input = useRef(null)
  const target = useRef(undefined)
  const rows = useMemo(() => rowsToSend(villages, reports, kept), [villages, reports, kept])
  const pick = (id) => {
    target.current = villages.find((v) => v.id === id)
    input.current.multiple = !target.current
    input.current.click()
  }

  if (cannot) return <CannotTest row={row} value={form.cannot} busy={busy} onChange={(text) => onChange({ cannot: text })} onBack={() => setCannot(false)} onGiveBack={onGiveBack} />
  return (
    <div className="dta-drop" {...drop}>
      <WorkCard label="Drive test form" className={`dta-drive-card${over ? ' is-over' : ''}`}
        head={(
          <SiteHead site={row} history>
            <DueChip row={row} />
            <button type="button" className="wk-link dta-cannot" onClick={() => setCannot(true)}>Can&apos;t test this site?</button>
          </SiteHead>
        )}
        foot={(
          <>
            <DateField label="Drive test date" text={form.date} today={today} error={form.date ? dateError : ''} onChange={(date) => onChange({ date })} />
            {again && <TextArea label="What did you change?" rows={1} maxLength={1000} value={form.comment} onChange={(comment) => onChange({ comment })} />}
            <div className="dta-send">
              <p>{needed.length ? `Still needed: ${listed(needed)}` : 'You cannot change it after sending'}</p>
              <button type="button" className="ik-main-button" disabled={needed.length > 0 || busy} aria-busy={busy || undefined} onClick={send}>Send for approval</button>
            </div>
          </>
        )}>
        {again && row.sent_back_comment && <Note icon="back" title={`Sent back: ${row.sent_back_comment}`} />}
        {villages.length > 0 && (
          <>
            <ReportRoute rows={rows} technologies={technologiesOf(row)} editable={!busy} onPick={pick} onRetry={onRetryReport}
              onRemove={(id) => onRemoveReport(id, reports[id])} onFiles={(id, files) => addFiles(files.slice(0, 1), villages.find((v) => v.id === id))} />
            <input ref={input} type="file" hidden multiple accept={REPORT_ACCEPT} aria-label="SSV report files"
              onChange={(e) => { const files = [...e.target.files]; if (files.length) addFiles(files, target.current); target.current = undefined; e.target.value = '' }} />
          </>
        )}
      </WorkCard>
      {unplaced.length > 0 && (
        <WhichVillage key={unplaced.length} file={unplaced[0]} villages={villages} hasReport={(id) => Boolean(reports[id]) || kept.includes(id)}
          onPick={placeNext} onSkip={() => placeNext(null)} />
      )}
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
      <ReportRoute rows={rows} technologies={technologiesOf(row)} onOpen={openReport} />
    </WorkCard>
  )
}
