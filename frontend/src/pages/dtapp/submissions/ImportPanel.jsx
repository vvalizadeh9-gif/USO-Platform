import { useRef, useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import Glyph from '../../../components/insights-kit/Glyph'
import ShamsiDateField from '../../../components/work-kit/ShamsiDateField'
import { detailMessage } from '../../../lib/apiError'
import { shamsiDay } from '../../../lib/shamsi'
import { plural } from '../words'
import * as api from './api'
import { hasDay } from './letter'

const isReady = (item) => item.state === 'ready'

/** One file read by the server; nothing is written yet. */
async function readFile(file) {
  try {
    const found = await api.previewImport(file)
    const state = found.already_imported ? 'known' : found.number_taken ? 'taken' : 'ready'
    return { file, found, state, date: shamsiDay(found.workbook_date) }
  } catch (err) {
    return { file, state: 'failed', error: detailMessage(err, 'This file could not be read.') }
  }
}

async function writeFile(item) {
  try {
    await api.commitImport(item.file, { digest: item.found.digest, date: item.date })
    return { ...item, state: 'done' }
  } catch (err) {
    return { ...item, state: 'failed', error: detailMessage(err, 'This file was not imported.') }
  }
}

const foundWords = (found) => [
  `${plural(found.matched, 'village')} matched`,
  `${found.unmatched} not matched`,
  found.skipped > 0 && `${found.skipped} skipped`,
  found.already_recorded > 0 && `${found.already_recorded} already recorded`,
].filter(Boolean).join(', ')

const STATE_WORDS = { known: 'Already imported', taken: 'This batch number is already recorded', done: 'Imported' }

function FileItem({ item, onDate }) {
  const { found, state, error } = item
  return (
    <li>
      <b>{found?.number ? `Batch #${found.number}` : 'No batch number'}</b>
      <small><bdi>{item.file.name}</bdi></small>
      {found && <p>{foundWords(found)}</p>}
      {state === 'ready' && <ShamsiDateField label="MTN letter date" value={item.date} onChange={onDate} />}
      {STATE_WORDS[state] && <p className={state === 'taken' ? 'wk-wrong' : 'dta-quiet'}>{STATE_WORDS[state]}</p>}
      {error && <p className="wk-wrong" role="alert">{error}</p>}
      {found?.unmatched_rows?.length > 0 && (
        <details>
          <summary>Rows that were not matched</summary>
          <ul>{found.unmatched_rows.map((r) => <li key={r.row}>Row {r.row}: {[r.site_code, r.site_type, r.village_code].filter(Boolean).join(', ')}</li>)}</ul>
        </details>
      )}
    </li>
  )
}

/** The batches sent before UEP, from their Excel files: each file is read
 * first, then imported with the date of its MTN letter (UEP-21). */
export default function ImportPanel({ onClose, onSaved }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  const ready = items.filter(isReady)

  const inTurn = async (list, step) => {
    setBusy(true)
    const next = []
    for (const item of list) next.push(await step(item))
    setItems(next)
    setBusy(false)
    return next
  }
  const pick = (files) => files.length && inTurn(files, readFile)
  const confirm = async () => {
    const next = await inTurn(items, (item) => (isReady(item) ? writeFile(item) : item))
    const done = next.filter((item) => item.state === 'done').length
    if (done === ready.length) onSaved(`${plural(done, 'past batch', 'past batches')} imported`)
  }
  return (
    <DetailsDrawer bySide path={[{ key: 'import', name: 'Import past batches' }]} onStep={onClose} onClose={onClose} summary="The Excel file of each batch, with its 18 columns."
      footer={(
        <button type="button" className="ik-main-button" disabled={!ready.length || busy || !ready.every(hasDay)} aria-busy={busy || undefined} onClick={confirm}>
          {ready.length ? `Import ${plural(ready.length, 'batch', 'batches')}` : 'Import'}
        </button>
      )}>
      <div className="dta-form">
        <button type="button" className="dta-zone" disabled={busy} onClick={() => inputRef.current.click()}>
          <Glyph name="upload" /><span><b>{busy ? 'Reading the files' : 'Choose files'}</b><small>XLSX, one or more</small></span>
        </button>
        <input ref={inputRef} type="file" accept=".xlsx" multiple hidden aria-label="Batch files" onChange={(e) => { pick([...e.target.files]); e.target.value = '' }} />
        <ul className="dta-imports">
          {items.map((item, i) => (
            <FileItem key={`${item.file.name}-${i}`} item={item} onDate={(date) => setItems((all) => all.map((x) => (x === item ? { ...x, date } : x)))} />
          ))}
        </ul>
      </div>
    </DetailsDrawer>
  )
}
