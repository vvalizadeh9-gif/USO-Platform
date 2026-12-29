import { useState } from 'react'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can } from '../../../lib/access'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Go, Quiet, Sheet } from '../kit/parts'
import { dayText, plural, timeText } from '../kit/words'
import { getFile } from './files'
import { KINDS, historyRows, takeBackText } from './historyRows'
import { sizeText } from './intake'

const LOOKS = Object.fromEntries(KINDS.map(([key, icon, name]) => [key, { icon, name }]))

/** All files, and one choice for each kind the person may see. */
function Filter({ kinds, value, onChange }) {
  return (
    <div className="up-kinds" role="group" aria-label="Kind of file">
      {[['all', 'tray', 'All files'], ...KINDS.filter(([key]) => kinds.includes(key))].map(([key, icon, name]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}><Glyph name={icon} size={18} />{name}</button>
      ))}
    </div>
  )
}

function Row({ row, latest, comparedId, onTakeOut, onWhatChanged }) {
  const { fail } = useAdmin()
  const { icon, name } = LOOKS[row.kinds[0]]
  const get = (url, filename) => getFile(url, filename).catch(fail)
  return (
    <tr className={latest ? 'is-latest' : ''}>
      <th scope="row">
        <span className="up-named">
          <span className={`up-kind is-${row.kinds[0]}`} aria-hidden="true"><Glyph name={icon} size={20} /></span>
          <span><b>{row.filename}</b><small>{[row.kinds.map((k) => LOOKS[k].name).join(', ') || name, row.size && sizeText(row.size)].filter(Boolean).join(' · ')}</small></span>
        </span>
      </th>
      <td className="up-came">
        {row.facts.map(([n, words]) => <span key={words}><b>{n.toLocaleString('en-US')}</b> {words}</span>)}
        {row.note && <small>{row.note}</small>}
      </td>
      <td className="up-by">{row.by}</td>
      <td className="up-when"><time dateTime={row.at}><b>{dayText(row.at)}</b><small>{timeText(row.at)}</small></time></td>
      <td className="up-acts">
        {onTakeOut && <Quiet aria-label={`Take out ${row.filename}`} onClick={onTakeOut}><Glyph name="undo" size={18} />Take out</Quiet>}
        {comparedId && <Quiet aria-label={`What changed by ${row.filename}`} onClick={() => onWhatChanged(comparedId)}><Glyph name="compare" size={18} />What changed</Quiet>}
        {row.changesUrl && <Quiet aria-label={`What changed by ${row.filename}`} onClick={() => get(row.changesUrl, `UEP_import_${row.batch.number}_changes.xlsx`)}><Glyph name="compare" size={18} />What changed</Quiet>}
        <Quiet aria-label={`Download ${row.filename}`} onClick={() => get(row.url, row.filename)}><Glyph name="download" size={18} />Download</Quiet>
      </td>
    </tr>
  )
}

function TakeOut({ row, onClose, onOut }) {
  const { say, fail } = useAdmin()
  const [busy, setBusy] = useState(false)
  const takeOut = async () => {
    setBusy(true)
    try {
      const { data } = await api.post(`/data-import/batches/${row.batch.id}/undo`)
      const kept = data.result?.kept_rows ?? 0
      say(kept ? `Taken out. ${plural(kept, 'row')} changed after it and stayed.` : `${row.filename} taken back out`)
      await onOut()
      onClose()
    } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <Sheet label="Take it out?" onClose={onClose} foot={<><Go disabled={busy} onClick={takeOut}>Take it out</Go><Quiet onClick={onClose}>Cancel</Quiet></>}>
      <h2 className="adm-huge">Take {row.filename} back out?</h2>
      <p className="adm-say">{takeBackText(row.batch.counts)}</p>
    </Sheet>
  )
}

/** Every file that came in, what it did, and the file itself. Drive tests and
 * letters can be taken out again. */
export default function History({ cpm, work, budget, kinds, ready, error, reload, comparedOf, onWhatChanged }) {
  const { user } = useAuth()
  const [kind, setKind] = useState('all')
  const [out, setOut] = useState(null)
  if (!ready) return <section className="adm-card up-history" aria-label="History"><PageWait error={error} onRetry={reload} /></section>
  const rows = historyRows({ cpm, work, budget })
  const shown = kind === 'all' ? rows : rows.filter((r) => r.kinds.includes(kind))
  const mayTakeOut = (row) => row.batch?.status === 'applied' && can(user, F.DATA_IMPORT, 'edit')
  return (
    <section className="adm-card up-history" aria-label="History">
      <Filter kinds={kinds} value={kind} onChange={setKind} />
      {!shown.length && <p className="adm-hint">No file came in yet.</p>}
      {shown.length > 0 && (
        <div className="up-scroll" tabIndex={0} role="region" aria-label="Files">
          <table>
            <thead><tr><th scope="col">File</th><th scope="col">What came in</th><th scope="col" className="up-by">By</th><th scope="col">When</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody key={kind}>
              {shown.map((row) => <Row key={row.key} row={row} latest={row.key === rows[0].key} comparedId={row.cpmId && comparedOf(row.cpmId)} onWhatChanged={onWhatChanged} onTakeOut={mayTakeOut(row) ? () => setOut(row) : null} />)}
            </tbody>
          </table>
        </div>
      )}
      {out && <TakeOut row={out} onClose={() => setOut(null)} onOut={reload} />}
    </section>
  )
}
