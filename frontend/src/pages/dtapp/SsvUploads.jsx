import { useRef } from 'react'
import { SSV_MAX_MB } from '../../components/SsvUpload'
import Glyph from '../../components/insights-kit/Glyph'
import GrowBar from '../../components/work-kit/GrowBar'
import { formatBytes } from '../../lib/numbers'
import { Fa } from './cells'

const ACCEPT = '.pdf,.xlsx,.zip'

function lineOf(village, entry, kept) {
  if (entry?.error) return <small className="is-wrong" role="alert">{entry.error}</small>
  if (entry) return <small><bdi>{entry.file.name}</bdi>, {formatBytes(entry.file.size)}</small>
  return <small>{kept ? 'Kept from the last round' : `Village ${village.code ?? 'without an ID'}`}</small>
}

function VillageRow({ village, entry, kept, onPick, onRemove }) {
  const has = Boolean(entry?.file) || (kept && !entry)
  const name = village.code ?? village.name
  return (
    <li className={has ? 'has-report' : undefined}>
      <span className="dta-doc"><Glyph name={has ? 'tick' : 'file'} /></span>
      <span className="dta-two"><b><Fa>{village.name}</Fa></b>{lineOf(village, entry, kept)}</span>
      {entry?.file
        ? <button type="button" className="ik-round" aria-label={`Remove the report of village ${name}`} title="Remove" onClick={() => onRemove(village.id)}><Glyph name="close" /></button>
        : <button type="button" className="ik-second-button dta-small" aria-label={`${kept ? 'Replace' : 'Add file'}, village ${name}`} onClick={() => onPick(village)}>{kept ? 'Replace' : 'Add file'}</button>}
    </li>
  )
}

/** One SSV report per village, added one by one or all together. */
export default function SsvUploads({ villages, reports, kept, onFiles, onRemove }) {
  const inputRef = useRef(null)
  const target = useRef(null)
  const has = villages.filter((v) => reports[v.id]?.file || (kept.includes(v.id) && !reports[v.id])).length
  const pick = (village) => {
    target.current = village
    inputRef.current.multiple = !village
    inputRef.current.click()
  }
  return (
    <section className="dta-ssv">
      <header><h3>One SSV report per village</h3><span className="dta-quiet" role="status">{has} of {villages.length}</span></header>
      <u className="dta-progress"><GrowBar value={(has / villages.length) * 100} /></u>
      <ul className="dta-reports">
        {villages.map((v) => <VillageRow key={v.id} village={v} entry={reports[v.id]} kept={kept.includes(v.id)} onPick={pick} onRemove={onRemove} />)}
      </ul>
      <button type="button" className="dta-zone" onClick={() => pick(undefined)}>
        <Glyph name="upload" />
        <span><b>Drop all files here</b><small>Matched by the village ID in the name. PDF, XLSX or ZIP, {SSV_MAX_MB} MB</small></span>
      </button>
      <input ref={inputRef} type="file" hidden multiple accept={ACCEPT} aria-label="SSV report files"
        onChange={(e) => { const files = [...e.target.files]; if (files.length) onFiles(files, target.current); e.target.value = '' }} />
    </section>
  )
}
