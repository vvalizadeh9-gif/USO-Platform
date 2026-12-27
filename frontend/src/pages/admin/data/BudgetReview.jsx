import { useState } from 'react'
import api from '../../../api/client'
import { describeBlobError, saveBlob } from '../../../lib/download'
import { useAdmin } from '../kit/adminContext'
import { Go, Link, Quiet } from '../kit/parts'
import { plural } from '../kit/words'
import Review from './Review'
import { sendFile } from './files'

const SHOWN = 6

async function saveErrors(file) {
  const form = new FormData()
  form.append('file', file)
  try {
    saveBlob((await api.post('/budget/sources/errors.xlsx', form, { responseType: 'blob' })).data, 'UEP_budget_errors.xlsx')
  } catch (err) {
    throw new Error(await describeBlobError(err), { cause: err })
  }
}

/** What this file would do, from its counts. */
function warningsOf(p) {
  return [
    p.same_file && 'This is the file UEP already uses.',
    p.removed > 0 && `${plural(p.removed, 'row')} of the file in use ${p.removed === 1 ? 'is' : 'are'} not in this one, and will go.`,
    ...p.warnings,
  ].filter(Boolean)
}

/** A file of the Budget page: what it changes, or the rows to correct first. */
export default function BudgetReview({ file, preview: p, onSaving = () => {}, onDone, onCancel }) {
  const { say, fail } = useAdmin()
  const [busy, setBusy] = useState(false)
  const wrong = p.error_count > 0
  const bring = async () => {
    setBusy(true)
    onSaving(true)
    try {
      await sendFile('/budget/sources/commit', file, { digest: p.digest })
      say(`${p.name}: ${p.after}`)
      onDone()
    } catch (err) { fail(err); setBusy(false); onSaving(false) }
  }
  return (
    <Review title={p.name} file={file} warnings={wrong ? [] : warningsOf(p)}
      facts={wrong ? [[p.error_count, p.error_count === 1 ? 'thing to correct' : 'things to correct'], [p.rows, 'rows are right']] : [[p.new, 'new'], [p.changed, 'changed'], [p.removed, 'removed']]}
      acts={wrong
        ? <><Go onClick={onCancel}>Choose another file</Go><Quiet onClick={() => saveErrors(file).catch(fail)}>Download the list</Quiet></>
        : <><Go disabled={busy || !p.rows || p.same_file} onClick={bring}>{busy ? 'Bringing it in' : 'Bring it in'}</Go><Quiet disabled={busy} onClick={onCancel}>Not now</Quiet></>}>
      {wrong ? (
        <>
          <p>Nothing is saved until every row is right.</p>
          <table className="adm-counts is-errors">
            <thead><tr><th scope="col">Row</th><th scope="col">Column</th><th scope="col">What is wrong</th></tr></thead>
            <tbody>{p.errors.slice(0, SHOWN).map((e, i) => <tr key={i}><th scope="row">{e.row}</th><td>{e.column}</td><td>{e.message}</td></tr>)}</tbody>
          </table>
          {p.error_count > SHOWN && <p>And {p.error_count - SHOWN} more. <Link onClick={() => saveErrors(file).catch(fail)}>See all in Excel</Link></p>}
        </>
      ) : (
        <dl className="is-swap">
          <div><dt>In use now</dt><dd>{p.before ?? 'No file yet'}</dd></div>
          <div><dt>After this file</dt><dd>{p.after}</dd></div>
        </dl>
      )}
    </Review>
  )
}
