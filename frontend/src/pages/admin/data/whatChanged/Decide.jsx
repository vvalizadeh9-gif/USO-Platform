import { useState } from 'react'
import api from '../../../../api/client'
import { useAdmin } from '../../kit/adminContext'
import { ChangeList, Go } from '../../kit/parts'
import { changeRow, decisionOf, takeWords } from '../changes'

/** The sites of this file that wait for an answer: take the CPM value, or keep ours. */
export default function Decide({ waiting, onDone }) {
  const { say, fail } = useAdmin()
  const [kept, setKept] = useState([])
  const [busy, setBusy] = useState(false)
  const rows = waiting.map((c) => ({ ...changeRow(c), id: c.id, take: !kept.includes(c.id) }))
  const save = async () => {
    setBusy(true)
    try {
      await api.post('/admin/cpm/change-requests/decide', { decisions: rows.map((r) => ({ id: r.id, decision: decisionOf(r) })) })
      say('The sites are up to date')
      onDone()
    } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <>
      <div className="wc-scroll" tabIndex={0} role="region" aria-label="To decide">
        <ChangeList rows={rows} onTake={(id, take) => setKept(take ? kept.filter((k) => k !== id) : [...kept, id])} />
      </div>
      <footer className="wc-foot"><p className="adm-hint">UEP keeps its own value until you save.</p><Go disabled={busy} onClick={save}>{busy ? 'Saving' : takeWords(rows)}</Go></footer>
    </>
  )
}
