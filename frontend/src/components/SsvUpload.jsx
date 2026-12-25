import { useId, useRef, useState } from 'react'
import { formatBytes, formatNumber } from '../lib/numbers'
import { REPORT_ACCEPT, REPORT_MAX_MB, matchFiles, missingReports } from '../lib/villageReport'
import ReportCheck from './report-check/ReportCheck'
import UploadLine from './report-check/UploadLine'
import Icon from './Icon'
import '../styles/ssv-upload.css'

const ON_ITS_WAY = ['waiting', 'sending', 'checking']

function Row({ village, entry, kept, onPick, onRemove }) {
  const [over, setOver] = useState(false)
  const input = useRef(null)
  const id = useId()
  const has = entry && entry.state !== 'refused'
  const moving = ON_ITS_WAY.includes(entry?.state)
  const failed = entry?.state === 'red' || entry?.state === 'refused'
  return (
    <li
      className={`ssv-row ${over ? 'is-over' : ''} ${failed ? 'is-error' : ''}`.trim()}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onPick(village.id, f) }}
    >
      <span className="ssv-village">
        <b className="ssv-fa">{village.name}</b>
        {entry?.error
          ? <small role="alert" className="ssv-error">{entry.error}</small>
          : <small>{village.code ? `Village ${village.code}` : 'Village'}</small>}
      </span>
      {moving ? (
        <span className="ssv-file is-moving">
          <UploadLine report={entry} />
          <button type="button" className="ssv-x" aria-label={`Stop the upload for ${village.name}`} onClick={() => onRemove(village.id, entry)}>
            <Icon name="close" size={16} />
          </button>
        </span>
      ) : has || (kept && !entry) ? (
        <span className="ssv-file">
          <span className="ssv-icon"><Icon name="document" size={20} />{!failed && <span className="ssv-ok" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M2 5.2l2 2 4-4.4" /></svg></span>}</span>
          <span className="ssv-meta">
            <span>{has ? entry.name : 'Report from the earlier round'}</span>
            <small>{has ? formatBytes(entry.size) : 'Kept · upload a new one to replace it'}</small>
          </span>
          {entry?.state === 'green' && (
            <button type="button" className="ssv-x" aria-label={`Remove the report for ${village.name}`} onClick={() => onRemove(village.id, entry)}>
              <Icon name="close" size={16} />
            </button>
          )}
          {entry?.state !== 'green' && (
            <button type="button" className="ssv-up" onClick={() => input.current?.click()}><Icon name="renew" size={16} />Replace</button>
          )}
        </span>
      ) : (
        <button type="button" className="ssv-up" onClick={() => input.current?.click()} aria-describedby={id}>
          <Icon name="upload" size={16} />{entry?.error ? 'Try again' : 'Upload SSV'}
        </button>
      )}
      <input
        ref={input} type="file" hidden accept={REPORT_ACCEPT} tabIndex={-1} aria-hidden="true"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(village.id, f); e.target.value = '' }}
      />
      <span id={id} className="uw-sr-only">Accepted: the Excel report or its ZIP, up to {REPORT_MAX_MB} MB</span>
      {entry?.check && <ReportCheck check={entry.check} name={village.name} />}
    </li>
  )
}

/**
 * One SSV report per village (UEP-52). Mandatory: the form keeps Send locked
 * until every village has one. A single drop zone sends each dropped file to
 * the village whose code is in its name; each row also takes its own file.
 * Each file is uploaded and checked against Resolution 283 at once (UEP-85);
 * `reports` is what useReportUploads holds for the site.
 */
export default function SsvUpload({ villages, reports, kept = [], onAdd, onRemove }) {
  const [note, setNote] = useState('')
  const [over, setOver] = useState(false)
  const picker = useRef(null)
  const done = villages.length - missingReports(villages, reports, kept).length

  const route = (files) => {
    const { matched, lost } = matchFiles(villages, files)
    matched.forEach(([id, file]) => onAdd(id, file))
    setNote(lost.length ? `No village code in the name of ${lost.map((file) => file.name).join(', ')}. Drop it on its village instead.` : '')
  }

  return (
    <section className="ssv" aria-labelledby="ssv-title">
      <div className="ssv-head">
        <Icon name="document" size={16} />
        <h3 id="ssv-title">SSV reports <span className="ssv-req" aria-hidden="true">*</span></h3>
        <span className="ssv-count" role="status">
          <b key={done} className="ssv-bump">{formatNumber(done)}</b> of {formatNumber(villages.length)} villages
        </span>
      </div>
      <div className="ssv-prog" aria-hidden="true"><i style={{ width: `${villages.length ? (done / villages.length) * 100 : 0}%` }} /></div>
      <div
        className={`ssv-drop ${over ? 'is-over' : ''}`.trim()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); route([...e.dataTransfer.files]) }}
      >
        <span className="ssv-drop-ic"><Icon name="upload" size={20} /></span>
        <span>
          <b>Drop all SSV files here</b>
          Each file goes to the village whose code is in its name. The Excel report or its ZIP, up to {REPORT_MAX_MB} MB.{' '}
          <button type="button" className="ssv-link" onClick={() => picker.current?.click()}>Browse</button>
        </span>
        <input
          ref={picker} type="file" hidden multiple accept={REPORT_ACCEPT} tabIndex={-1} aria-hidden="true"
          onChange={(e) => { route([...e.target.files]); e.target.value = '' }}
        />
      </div>
      {note && <p className="ssv-note" role="alert">{note}</p>}
      <ul className="ssv-list" aria-label="SSV report per village">
        {villages.map((v) => (
          <Row
            key={v.id} village={v} entry={reports[v.id]} kept={kept.includes(v.id)}
            onPick={onAdd} onRemove={onRemove}
          />
        ))}
      </ul>
    </section>
  )
}
