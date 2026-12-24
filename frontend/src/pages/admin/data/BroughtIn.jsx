import { useState } from 'react'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can } from '../../../lib/access'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Go, Link, Quiet, Sheet } from '../kit/parts'
import { dayText, plural } from '../kit/words'
import { kindsText } from './WorkReview'
import { getFile } from './files'

const FIRST = 6
const upper = (text) => text.replace(/^./, (c) => c.toUpperCase())

const cpmRow = (h) => ({
  key: `cpm${h.id}`, name: 'CPM file', file: h.filename, at: h.created_at, by: h.imported_by_name,
  result: [plural(h.new_count, 'new site'), plural(h.new_villages_count, 'new village'), h.changed_count > 0 && plural(h.changed_count, 'site changed', 'sites changed')].filter(Boolean).join(', '),
  get: () => getFile(`/admin/cpm/imports/${h.id}/workbook`, h.filename),
})
const workRow = (b) => ({
  key: `work${b.id}`, batch: b, name: upper(kindsText(b.counts)), file: b.filename, at: b.applied_at, by: b.uploaded_by,
  result: b.status === 'undone' ? 'Taken back out' : `${plural(b.counts.records ?? 0, 'record')} brought in`,
  get: () => getFile(`/data-import/batches/${b.id}/file`, b.filename),
  changes: () => getFile(`/data-import/batches/${b.id}/changes.xlsx`, `UEP_import_${b.number}_changes.xlsx`),
})

const budgetRow = (f) => ({
  key: `budget${f.id}`, name: f.name, file: f.filename, at: f.at, by: f.by, result: f.taken_out ? 'Taken back out' : f.summary,
  get: () => getFile(`/budget/files/${f.id}`, f.filename),
})

/** Every file that came in, and what it did. Drive tests and letters can be taken out again. */
export default function BroughtIn({ cpm = [], work = [], budget = [], ready, error, reload }) {
  const { user } = useAuth()
  const { say, fail } = useAdmin()
  const [all, setAll] = useState(false)
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState(false)
  if (!ready) return <section className="adm-card adm-files"><h2>Brought in</h2><PageWait error={error} onRetry={reload} /></section>
  const rows = [...cpm.map(cpmRow), ...work.filter((b) => b.applied_at).map(workRow), ...budget.flatMap((s) => s.files.map((f) => budgetRow({ ...f, name: s.name })))].sort((a, b) => new Date(b.at) - new Date(a.at))
  const takeOut = async () => {
    setBusy(true)
    try {
      const { data } = await api.post(`/data-import/batches/${out.batch.id}/undo`)
      const kept = data.result?.kept_rows ?? 0
      say(kept ? `Taken out. ${plural(kept, 'row')} changed after it and stayed.` : `${out.name} taken back out`)
      setOut(null)
    } catch (err) { fail(err) }
    await reload()
    setBusy(false)
  }
  return (
    <section className="adm-card adm-files" aria-label="Brought in">
      <h2>Brought in</h2>
      {!rows.length && <p className="adm-hint">No file came in yet.</p>}
      <ol>
        {rows.slice(0, all ? undefined : FIRST).map((r) => (
          <li key={r.key}>
            <time dateTime={r.at}>{dayText(r.at)}</time>
            <span><b>{r.name}</b><small>{[r.result, r.by].filter(Boolean).join(' · ')}</small><span className="adm-links"><Link title={r.file} onClick={() => r.get().catch(fail)}>File</Link>{r.changes && <Link onClick={() => r.changes().catch(fail)}>What changed</Link>}</span></span>
            {r.batch?.status === 'applied' && can(user, F.DATA_IMPORT, 'edit') && <Quiet onClick={() => setOut(r)}><Glyph name="undo" size={18} />Take out</Quiet>}
          </li>
        ))}
      </ol>
      {rows.length > FIRST && <Quiet onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${rows.length}`}</Quiet>}
      {out && (
        <Sheet label="Take it out?" onClose={() => setOut(null)} foot={<><Go disabled={busy} onClick={takeOut}>Take it out</Go><Quiet onClick={() => setOut(null)}>Cancel</Quiet></>}>
          <h2 className="adm-huge">Take {out.file} back out?</h2>
          <p className="adm-say">This takes back {plural(out.batch.counts.records ?? 0, 'record')} of {[out.batch.counts.sites && plural(out.batch.counts.sites, 'site'), out.batch.counts.villages && plural(out.batch.counts.villages, 'village')].filter(Boolean).join(' and ')}. What changed after this file stays.</p>
        </Sheet>
      )}
    </section>
  )
}
