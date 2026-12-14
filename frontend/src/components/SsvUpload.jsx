import { useId, useRef, useState } from 'react'
import { formatNumber } from '../lib/numbers'
import Icon from './Icon'
import '../styles/ssv-upload.css'

export const SSV_TYPES = ['pdf', 'xlsx', 'zip']
export const SSV_MAX_MB = 20

const extOf = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '')
const sizeText = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`

/** The reason a file cannot be the SSV report, or '' when it can. */
export function ssvProblem(file) {
  if (!SSV_TYPES.includes(extOf(file.name))) return `${file.name} is not a PDF, XLSX or ZIP file`
  if (file.size > SSV_MAX_MB * 1048576) return `${file.name} is over ${SSV_MAX_MB} MB`
  return ''
}

/** Villages still without a report (neither chosen now nor kept from an earlier round). */
export const missingSsv = (villages, reports, kept = []) =>
  villages.filter((v) => !(reports[v.id] && !reports[v.id].error) && !kept.includes(v.id))

function Row({ village, entry, kept, onPick, onDrop, onRemove }) {
  const [over, setOver] = useState(false)
  const input = useRef(null)
  const id = useId()
  const has = entry && !entry.error
  return (
    <li
      className={`ssv-row ${over ? 'is-over' : ''} ${entry?.error ? 'is-error' : ''}`.trim()}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onDrop(village.id, f) }}
    >
      <span className="ssv-village">
        <b className="ssv-fa">{village.name}</b>
        {entry?.error
          ? <small role="alert" className="ssv-error">{entry.error}</small>
          : <small>{village.code ? `Village ${village.code}` : 'Village'}</small>}
      </span>
      {has || kept ? (
        <span className="ssv-file">
          <span className="ssv-icon"><Icon name="document--pdf" size={20} /><span className="ssv-ok" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M2 5.2l2 2 4-4.4" /></svg></span></span>
          <span className="ssv-meta">
            <span>{has ? entry.file.name : 'Report from the earlier round'}</span>
            <small>{has ? sizeText(entry.file.size) : 'Kept · upload a new one to replace it'}</small>
          </span>
          {has && (
            <button type="button" className="ssv-x" aria-label={`Remove the report for ${village.name}`} onClick={() => onRemove(village.id)}>
              <Icon name="close" size={16} />
            </button>
          )}
          {!has && (
            <button type="button" className="ssv-up" onClick={() => input.current?.click()}><Icon name="renew" size={16} />Replace</button>
          )}
        </span>
      ) : (
        <button type="button" className="ssv-up" onClick={() => input.current?.click()} aria-describedby={id}>
          <Icon name="upload" size={16} />{entry?.error ? 'Try again' : 'Upload SSV'}
        </button>
      )}
      <input
        ref={input} type="file" hidden accept=".pdf,.xlsx,.zip" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(village.id, f); e.target.value = '' }}
      />
      <span id={id} className="uw-sr-only">Accepted: PDF, XLSX or ZIP, up to {SSV_MAX_MB} MB</span>
    </li>
  )
}

/**
 * One SSV report per village (UEP-52). Mandatory: the form keeps Send locked
 * until every village has one. A single drop zone sends each dropped file to
 * the village whose code is in its name; each row also takes its own file.
 * `reports` is `{ [villageId]: { file } | { error } }`, owned by the form.
 */
export default function SsvUpload({ villages, reports, kept = [], onChange }) {
  const [note, setNote] = useState('')
  const [over, setOver] = useState(false)
  const picker = useRef(null)
  const done = villages.filter((v) => (reports[v.id] && !reports[v.id].error) || kept.includes(v.id)).length

  const put = (villageId, file) => {
    const problem = ssvProblem(file)
    onChange({ ...reports, [villageId]: problem ? { error: problem } : { file } })
  }
  const remove = (villageId) => {
    const next = { ...reports }
    delete next[villageId]
    onChange(next)
  }
  const route = (files) => {
    const next = { ...reports }
    const lost = []
    for (const file of files) {
      const village = villages.find((v) => v.code && file.name.includes(String(v.code)))
      if (!village) { lost.push(file.name); continue }
      const problem = ssvProblem(file)
      next[village.id] = problem ? { error: problem } : { file }
    }
    onChange(next)
    setNote(lost.length ? `No village code in the name of ${lost.join(', ')}. Drop it on its village instead.` : '')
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
          Each file goes to the village whose code is in its name. PDF, XLSX or ZIP, up to {SSV_MAX_MB} MB.{' '}
          <button type="button" className="ssv-link" onClick={() => picker.current?.click()}>Browse</button>
        </span>
        <input
          ref={picker} type="file" hidden multiple accept=".pdf,.xlsx,.zip" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { route([...e.target.files]); e.target.value = '' }}
        />
      </div>
      {note && <p className="ssv-note" role="alert">{note}</p>}
      <ul className="ssv-list" aria-label="SSV report per village">
        {villages.map((v) => (
          <Row
            key={v.id} village={v} entry={reports[v.id]} kept={kept.includes(v.id)}
            onPick={put} onDrop={put} onRemove={remove}
          />
        ))}
      </ul>
    </section>
  )
}
