import { useState } from 'react'
import api from '../../../api/client'
import { useReads } from '../../../lib/useReads'
import { useAdmin } from '../kit/adminContext'
import { ChangeList, Go, Link, Quiet } from '../kit/parts'
import { plural } from '../kit/words'
import Review from './Review'
import { getFile } from './files'

const KINDS = ['dt', 'ict', 'cra']
const NAMES = { dt: 'drive tests', ict: 'ICT letters', cra: 'CRA letters' }
const WARNINGS_SHOWN = 3
const totalOf = (counts, key) => KINDS.reduce((n, kind) => n + (counts?.[kind]?.[key] ?? 0), 0)

/** "ICT letters", or the kinds a file has. */
export function kindsText(counts) {
  const kinds = KINDS.filter((kind) => Object.values(counts?.[kind] ?? {}).some((n) => n > 0)).map((kind) => NAMES[kind])
  return kinds.length ? kinds.join(' and ').replace(' and ICT letters and', ', ICT letters and') : 'drive tests and letters'
}

const shown = (value) => (value === null || value === '' ? 'Empty' : String(value))
const rowOf = (item) => ({
  id: item.id, site: item.village_code ?? item.site_id, what: item.field_label, note: item.village_code ? `Site ${item.site_id}` : item.site_type,
  from: shown(item.uep_value), to: shown(item.file_value), take: item.decision ? item.decision === 'file' : null,
})

/** The rows where UEP already has another value: each needs an answer. */
function Conflicts({ batch, onDecided }) {
  const { fail } = useAdmin()
  const [page, setPage] = useState(1)
  const url = `/data-import/batches/${batch.id}`
  const { data, reload } = useReads([{ url: `${url}/preview`, params: { tab: 'conflicts', page } }])
  const decide = async (body) => {
    try { const { data: said } = await api.post(`${url}/decisions`, body); onDecided(said.decisions); await reload() } catch (err) { fail(err) }
  }
  const pages = data ? Math.ceil(data[0].total / data[0].page_size) : 1
  return (
    <>
      <h3>{plural(batch.decisions.conflicts, 'value differs', 'values differ')} from UEP</h3>
      <p className="adm-links"><Link onClick={() => decide({ decision: 'file', all: true })}>Take all</Link><Link onClick={() => decide({ decision: 'keep', all: true })}>Keep all of ours</Link></p>
      {data && <ChangeList rows={data[0].items.map(rowOf)} onTake={(id, take) => decide({ decision: take ? 'file' : 'keep', change_ids: [id] })} />}
      {pages > 1 && <p className="adm-links"><Link disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Link><span>{page} of {pages}</span><Link disabled={page === pages} onClick={() => setPage(page + 1)}>Next</Link></p>}
    </>
  )
}

function Errors({ batch }) {
  const { fail } = useAdmin()
  const url = `/data-import/batches/${batch.id}`
  const { data } = useReads([{ url: `${url}/preview`, params: { tab: 'errors', page: 1 } }])
  return (
    <>
      <h3>{plural(batch.counts.row_errors, 'row')} left out</h3>
      <ul className="adm-lately">{data?.[0].items.slice(0, 5).map((item) => <li key={item.row}><span><b>Row {item.row}</b> {item.messages.join('. ')}</span></li>)}</ul>
      <p className="adm-links"><Link onClick={() => getFile(`${url}/errors.xlsx`, `UEP_import_${batch.number}_errors.xlsx`).catch(fail)}>Download these rows</Link></p>
    </>
  )
}

/** Drive tests and ICT or CRA letters, from UEP's own template. */
export default function WorkReview({ file, preview, onSaving = () => {}, onDone, onChanged, onCancel }) {
  const { say, fail } = useAdmin()
  const [batch, setBatch] = useState(preview)
  const [busy, setBusy] = useState(false)
  const { counts, decisions } = batch
  const what = kindsText(counts)
  const bring = async () => {
    setBusy(true)
    onSaving(true)
    try {
      await api.post(`/data-import/batches/${batch.id}/apply`)
      const result = { title: 'The file is in', facts: [[decisions.to_apply, 'changes']] }
      // Taking it back leaves the card as it is; only the lists are read again.
      say(`${plural(decisions.to_apply, 'change')} brought in`, async () => { await api.post(`/data-import/batches/${batch.id}/undo`); onChanged?.() })
      onDone(result)
    } catch (err) { fail(err); setBusy(false); onSaving(false) }
  }
  const press = () => {
    if (busy) return 'Bringing it in'
    if (decisions.undecided) return `${plural(decisions.undecided, 'value needs', 'values need')} an answer`
    return decisions.to_apply ? 'Bring it in' : 'Nothing new in this file'
  }
  const warnings = [
    ...(counts.already_imported_as ? [`This file was brought in before, as number ${counts.already_imported_as}.`] : []),
    ...(counts.warnings ?? []).slice(0, WARNINGS_SHOWN),
  ]
  return (
    <Review title={`These are ${what}`} file={file} warnings={warnings}
      facts={[[totalOf(counts, 'new'), 'new'], [totalOf(counts, 'same'), 'already in UEP'], ...(decisions.conflicts ? [[decisions.conflicts, 'different from UEP']] : [])]}
      acts={<><Go disabled={busy || decisions.undecided > 0 || !decisions.to_apply} onClick={bring}>{press()}</Go><Quiet disabled={busy} onClick={onCancel}>Not now</Quiet></>}>
      {decisions.conflicts > 0 && <Conflicts batch={batch} onDecided={(next) => setBatch({ ...batch, decisions: next })} />}
      {counts.row_errors > 0 && <Errors batch={batch} />}
    </Review>
  )
}
