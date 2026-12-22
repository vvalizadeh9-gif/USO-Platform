import { useMemo, useState } from 'react'
import { missingSsv } from '../../components/SsvUpload'
import DateField from '../../components/work-kit/DateField'
import { TextArea } from '../../components/work-kit/Field'
import Glyph from '../../components/insights-kit/Glyph'
import WorkCard from '../../components/work-kit/WorkCard'
import { dtDateError, formatDtDate, parseDtDate, tehranDayOf, tehranTodayIso } from '../../lib/dtDate'
import { CardBody, CardButtons, Note, SiteHead } from './CardParts'
import { Fa, Facts } from './cells'
import { DueChip } from './DueChip'
import SsvUploads from './SsvUploads'
import { matchFiles } from './ssvFiles'
import { plural } from './words'

export const EMPTY_FORM = Object.freeze({ date: '', reports: Object.freeze({}), comment: '', cannot: '' })
const LEAST_REASON = 3
const NO_VILLAGES = []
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
      <CardBody label="Return this site">
        <TextArea label="Why can't you test this site?" rows={4} maxLength={1000} placeholder="Road blocked, site down, no access" value={value} onChange={onChange} />
        <p className="dta-quiet">The site leaves your list and goes back to the coordinator.</p>
      </CardBody>
    </WorkCard>
  )
}

/** One drive test: its date, one SSV report per village, and what changed
 * when it was sent back. It is locked once sent. */
export default function DriveTestForm({ row, form, busy, onChange, onSend, onGiveBack, onLost }) {
  const [cannot, setCannot] = useState(false)
  const today = useMemo(() => tehranTodayIso(), [])
  const villages = row.villages ?? NO_VILLAGES
  const kept = row.ssv_kept ?? NO_VILLAGES
  const again = row.status === 'sent_back'
  const dateError = dtDateError(form.date, { today, onAir: row.on_air_date })
  const missing = missingSsv(villages, form.reports, kept).length
  const needed = [dateError && 'date', missing > 0 && plural(missing, 'report'), again && !form.comment.trim() && 'comment'].filter(Boolean)

  const addFiles = (files, village) => {
    const { reports, lost } = matchFiles(villages, files, village)
    onChange({ reports: { ...form.reports, ...reports } })
    if (lost.length) onLost(`No village ID in the name of ${lost.join(', ')}. Add it on its village.`)
  }
  const { over, drop } = useDrop(addFiles)
  const send = () => onSend({
    execution_date: parseDtDate(form.date),
    comment: again ? form.comment.trim() : undefined,
    reports: Object.fromEntries(Object.entries(form.reports).filter(([, entry]) => entry.file).map(([id, entry]) => [id, entry.file])),
  })

  if (cannot) return <CannotTest row={row} value={form.cannot} busy={busy} onChange={(text) => onChange({ cannot: text })} onBack={() => setCannot(false)} onGiveBack={onGiveBack} />
  return (
    <div className="dta-drop" {...drop}>
      <WorkCard label="Drive test form" className={`dta-act is-tall${over ? ' is-over' : ''}`} head={<SiteHead site={row} history><DueChip row={row} /></SiteHead>}
        foot={(
          <>
            <p className="dta-foot-line">{needed.length ? `Still needed: ${listed(needed)}` : 'You cannot change it after sending'}</p>
            <button type="button" className="ik-main-button" disabled={needed.length > 0 || busy} aria-busy={busy || undefined} onClick={send}>Send for approval</button>
          </>
        )}>
        <CardBody label="Drive test form">
          {again && row.sent_back_comment && <Note icon="back" title={`Sent back: ${row.sent_back_comment}`} />}
          <DateField label="Drive test date" text={form.date} today={today} error={form.date ? dateError : ''} onChange={(date) => onChange({ date })} />
          {villages.length > 0 && (
            <SsvUploads villages={villages} reports={form.reports} kept={kept} onFiles={addFiles}
              onRemove={(id) => onChange({ reports: Object.fromEntries(Object.entries(form.reports).filter(([key]) => key !== String(id))) })} />
          )}
          {again && <TextArea label="What did you change?" rows={2} maxLength={1000} value={form.comment} onChange={(comment) => onChange({ comment })} />}
          <button type="button" className="wk-link dta-cannot" onClick={() => setCannot(true)}>Can&apos;t test this site?</button>
        </CardBody>
      </WorkCard>
    </div>
  )
}

/** A drive test that waits for approval. */
export function SentTest({ row }) {
  const names = row.evidence_filenames || []
  return (
    <WorkCard label="Sent drive test" className="dta-act is-tall" head={<SiteHead site={row} history />} foot={<p>Waiting for approval. The reviewer can send it back.</p>}>
      <CardBody label="Sent drive test">
        <Facts facts={[
          ['Province', <Fa key="p">{row.province}</Fa>], ['Technology', (row.requested_technologies || []).join(', ')],
          ['Drive test', formatDtDate(row.execution_date)], ['Sent', formatDtDate(tehranDayOf(row.submitted_at))],
        ]} />
        <h3 className="dta-label">{names.length ? 'SSV reports' : 'Villages'}</h3>
        <ul className="dta-reports">
          {names.length
            ? names.map((name) => <li key={name} className="has-report"><span className="dta-doc"><Glyph name="file" /></span><span className="dta-two"><b><bdi>{name}</bdi></b></span></li>)
            : (row.villages || []).map((v) => <li key={v.id}><span className="dta-two"><b><Fa>{v.name}</Fa></b><small>Village {v.code}</small></span></li>)}
        </ul>
      </CardBody>
    </WorkCard>
  )
}
