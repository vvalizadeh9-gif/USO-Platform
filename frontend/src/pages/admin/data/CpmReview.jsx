import { useState } from 'react'
import api from '../../../api/client'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can } from '../../../lib/access'
import { useAdmin } from '../kit/adminContext'
import { ChangeList, Go, Quiet } from '../kit/parts'
import { plural } from '../kit/words'
import Review from './Review'
import { changeRow, decisionOf, keyOf, takeWords } from './changes'
import { sendHeld } from './files'

/** The monthly CPM file. The sites that differ are decided here, with the import. */
export default function CpmReview({ file, upload, preview, onSaving = () => {}, onDone, onCancel }) {
  const { user } = useAuth()
  const { say, fail } = useAdmin()
  const [rows, setRows] = useState(() => preview.changes.map((c) => changeRow(c)))
  const [busy, setBusy] = useState(false)
  const canDecide = can(user, F.CPM_CHANGE_REQUESTS, 'edit')
  const bring = async () => {
    setBusy(true)
    onSaving(true)
    try {
      const done = await sendHeld('/admin/cpm/import', file, upload)
      if (rows.length && canDecide) {
        // The import leaves the differences waiting; the answers given here close them.
        const { data: waiting } = await api.get('/admin/cpm/change-requests')
        const answers = new Map(rows.map((r) => [r.id, r]))
        const decisions = waiting.filter((c) => answers.has(keyOf(c))).map((c) => ({ id: c.id, decision: decisionOf(answers.get(keyOf(c))) }))
        if (decisions.length) await api.post('/admin/cpm/change-requests/decide', { decisions })
      }
      say(`The CPM file is in: ${plural(done.new_count, 'new site')}`)
      onDone({ title: 'The CPM file is in', facts: [[done.new_count, 'new sites'], [done.new_villages_count, 'new villages']] })
    } catch (err) { fail(err); setBusy(false); onSaving(false) }
  }
  const warnings = [...preview.header_warnings, ...(preview.skipped_satellite ? [`${plural(preview.skipped_satellite, 'satellite row')} left out, as always.`] : [])]
  return (
    <Review title="This is the CPM file" file={file} warnings={warnings}
      facts={[[preview.new_count, 'new sites'], [preview.new_villages_count, 'new villages'], [preview.unchanged_count, 'the same as before']]}
      acts={<><Go disabled={busy} onClick={bring}>{busy ? 'Bringing it in' : rows.length && canDecide ? `${takeWords(rows)} and bring it in` : 'Bring it in'}</Go><Quiet disabled={busy} onClick={onCancel}>Not now</Quiet></>}>
      {rows.length > 0 && (
        <>
          <h3>{plural(new Set(rows.map((r) => r.site)).size, 'site differs', 'sites differ')} from UEP</h3>
          {canDecide ? <ChangeList rows={rows} onTake={(id, take) => setRows(rows.map((r) => (r.id === id ? { ...r, take } : r)))} /> : <p className="adm-hint">A project manager decides about them on Today.</p>}
        </>
      )}
    </Review>
  )
}
