import { useEffect, useMemo, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import CheckStage from '../../components/report-check/CheckStage'
import ReportCheck from '../../components/report-check/ReportCheck'
import UploadLine from '../../components/report-check/UploadLine'
import GrowBar from '../../components/work-kit/GrowBar'
import { formatBytes } from '../../lib/numbers'
import { REPORT_ACCEPT, REPORT_MAX_MB, missingReports } from '../../lib/villageReport'
import { Fa } from './cells'

const ON_ITS_WAY = ['waiting', 'sending', 'checking']

function lineOf(village, report, kept) {
  if (ON_ITS_WAY.includes(report?.state)) return <UploadLine report={report} />
  if (report?.state === 'refused') return <small className="is-wrong" role="alert">{report.error}</small>
  if (report) return <small><bdi>{report.name}</bdi>, {formatBytes(report.size)}</small>
  return <small>{kept ? 'Kept from the last round' : `Village ${village.code ?? 'without an ID'}`}</small>
}

function VillageRow({ village, report, kept, onPick, onRemove, onWatch }) {
  const passed = report ? report.state === 'green' : kept
  const name = village.code ?? village.name
  const isMoving = ON_ITS_WAY.includes(report?.state)
  const held = report && report.state !== 'refused' && report.state !== 'red'
  return (
    <li className={passed ? 'has-report' : undefined}>
      <span className="dta-doc"><Glyph name={passed ? 'tick' : 'file'} /></span>
      <span className="dta-two"><b><Fa>{village.name}</Fa></b>{lineOf(village, report, kept)}</span>
      {isMoving && <button type="button" className="ik-second-button dta-small" aria-label={`Watch the upload of village ${name}`} onClick={onWatch}>Watch</button>}
      {held
        ? <button type="button" className="ik-round" aria-label={`${report.state === 'green' ? 'Remove' : 'Stop'} the report of village ${name}`} title={report.state === 'green' ? 'Remove' : 'Stop'} onClick={() => onRemove(village.id, report)}><Glyph name="close" /></button>
        : <button type="button" className="ik-second-button dta-small" aria-label={`${kept || report ? 'Replace' : 'Add file'}, village ${name}`} onClick={() => onPick(village)}>{kept || report ? 'Replace' : 'Add file'}</button>}
      {report?.check && <ReportCheck check={report.check} name={`village ${name}`} />}
    </li>
  )
}

/** One SSV report per village, added one by one or all together. Each is
 * uploaded and checked against Resolution 283 at once (UEP-85). */
export default function SsvUploads({ villages, technologies, reports, kept, onFiles, onRemove }) {
  const inputRef = useRef(null)
  const [watching, setWatching] = useState(false)
  // What was uploaded on this visit: only that has a run to show.
  const items = useMemo(() => villages.filter((v) => reports[v.id]?.run).map((v) => ({ ...reports[v.id], id: v.id, village: v.name, technologies })), [villages, reports, technologies])
  const target = useRef(null)
  const newest = Math.max(0, ...items.map((item) => item.run))
  const seen = useRef(newest)
  useEffect(() => {
    if (newest > seen.current) setWatching(true)
    seen.current = newest
  }, [newest])
  const has = villages.length - missingReports(villages, reports, kept).length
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
        {villages.map((v) => <VillageRow key={v.id} village={v} report={reports[v.id]} kept={kept.includes(v.id)} onPick={pick} onRemove={onRemove} onWatch={() => setWatching(true)} />)}
      </ul>
      <button type="button" className="dta-zone" onClick={() => pick(undefined)}>
        <Glyph name="upload" />
        <span><b>Drop all files here</b><small>Matched by the village ID in the name. The Excel report or its ZIP, {REPORT_MAX_MB} MB</small></span>
      </button>
      <input ref={inputRef} type="file" hidden multiple accept={REPORT_ACCEPT} aria-label="SSV report files"
        onChange={(e) => { const files = [...e.target.files]; if (files.length) onFiles(files, target.current); e.target.value = '' }} />
      <CheckStage items={items} open={watching && items.length > 0} onClose={() => setWatching(false)} onReplace={(id) => pick(villages.find((v) => v.id === id))} />
    </section>
  )
}
