import { useState } from 'react'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can } from '../../../lib/access'
import { useAdmin } from '../kit/adminContext'
import { Go, Quiet } from '../kit/parts'
import { useNavigate } from 'react-router-dom'
import { plural } from '../kit/words'
import Review from './Review'
import StageLadder from './whatChanged/StageLadder'
import { sendHeld } from './files'
import TypeLadder from './whatChanged/TypeLadder'
import { totalRow } from './whatChanged/model'
import '../../../styles/what-changed.css'

/** The new totals by type, for who wants them before saying yes. */
function ByType({ comparison }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="wc-by-type">
      <Quiet aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the types' : 'See it by type'}</Quiet>
      {open && <div className="wc-coming"><TypeLadder file={comparison} /></div>}
    </div>
  )
}

/** What came and what went against the CPM file before it. */
const comparedFacts = (comparison) => {
  const sites = totalRow(comparison.sites), villages = totalRow(comparison.villages)
  return [[sites.added, 'new sites'], [sites.removed, 'sites removed'], [villages.added, 'new villages'], [villages.removed, 'villages removed']]
}

/** The monthly CPM file. Sites before on air are taken over with it; the others
 * wait on What changed, which opens when the file is in. */
export default function CpmReview({ file, upload, preview, onSaving = () => {}, onDone, onCancel }) {
  const { user } = useAuth()
  const { say, fail } = useAdmin()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const asks = preview.sites.some((s) => s.asks)
  const canDecide = can(user, F.CPM_CHANGE_REQUESTS, 'edit')
  const bring = async () => {
    setBusy(true)
    onSaving(true)
    try {
      const done = await sendHeld('/admin/cpm/import', file, upload)
      say(`The CPM file is in: ${plural(done.new_count, 'new site')}`)
      onDone({ title: 'The CPM file is in', facts: [[done.new_count, 'new sites'], [done.new_villages_count, 'new villages']] })
      if (asks && canDecide) navigate('/admin/data?view=changed')
    } catch (err) { fail(err); setBusy(false); onSaving(false) }
  }
  const warnings = [...preview.header_warnings, ...(preview.skipped_satellite ? [`${plural(preview.skipped_satellite, 'satellite row')} left out, as always.`] : [])]
  return (
    <Review title="This is the CPM file" file={file} warnings={warnings}
      facts={preview.comparison?.previous ? comparedFacts(preview.comparison) : [[preview.new_count, 'new sites'], [preview.new_villages_count, 'new villages'], [preview.unchanged_count, 'the same as before']]}
      acts={<><Go disabled={busy} onClick={bring}>{busy ? 'Importing' : asks && canDecide ? 'Import and answer' : 'Import'}</Go><Quiet disabled={busy} onClick={onCancel}>Not now</Quiet></>}>
      {preview.sites.length > 0 && <div className="wc-coming"><StageLadder sites={preview.sites} canAnswer={canDecide} coming /></div>}
      {preview.comparison?.previous && <ByType comparison={preview.comparison} />}
    </Review>
  )
}
