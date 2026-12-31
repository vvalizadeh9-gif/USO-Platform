import { useCallback, useMemo, useState } from 'react'
import WorkCard from '../../../components/work-kit/WorkCard'
import { NothingHere } from '../DtAppPage'
import { HistoryState } from '../SiteHistory'
import { useExport } from '../useExport'
import { useListView } from '../useListView'
import { useLoad } from '../useLoad'
import { plural } from '../words'
import * as api from './api'
import BatchCard from './BatchCard'
import BatchList from './BatchList'
import SubmissionsView from './SubmissionsView'
import { useSubmissions, useViewReload } from './submissionsContext'
import { VILLAGE_VALUES, withVillage } from './VillageCells'
import VillageGroups from './VillageGroups'

const NO_ROWS = []
const isLate = (batch) => (batch.mojri?.follow_up ?? 0) > 0
const FIRST_SORT = { key: 'site', dir: 1 }

/** One batch, and what ICT was told of its late villages. */
async function withRaised(number) {
  const batch = await api.fetchBatch(number)
  if (!isLate(batch)) return batch
  const { rows } = await api.fetchFollowUp()
  const said = new Map(rows.map((row) => [row.item_id, row]))
  return { ...batch, villages: batch.villages.map((row) => ({ ...row, ...said.get(row.item_id) })) }
}

/** Late villages that went to ICT before UEP: they have no batch, but can be
 * told to ICT and sent again as any other. */
function OutsideCard({ villages, total }) {
  return (
    <WorkCard label="Sent outside UEP" className="dta-wide" head={<header className="dta-batch-head"><div><h2>Sent outside UEP</h2></div><p>{plural(total, 'village')} not in Mojri yet, sent before UEP had batches</p></header>}>
      <VillageGroups villages={villages} />
    </WorkCard>
  )
}

/** Batches: all of them at the left, the open one at the right (UEP-83).
 * @param {{ number?: number, onBatch: (number: number) => void, find?: string, late?: boolean }} props */
export default function BatchesView({ number, onBatch, find, late: firstLate = false }) {
  const list = useLoad(() => api.fetchBatches().then((d) => d.rows), 'batches', { memo: 'dt:batches' })
  const { summary, canAct, openPanel } = useSubmissions()
  const hasLate = !summary.scoped && summary.follow_up.late > 0
  const lateRows = useLoad(() => (hasLate ? api.fetchFollowUp().then((d) => d.rows) : Promise.resolve(NO_ROWS)), `late-${hasLate}`)
  const outside = useMemo(() => withVillage((lateRows.data ?? NO_ROWS).filter((row) => row.batch_number == null).map((row) => ({ ...row, mojri: 'follow_up' }))), [lateRows.data])
  const [outsideAsked, setOutsideAsked] = useState(false)
  const isOutside = outsideAsked && outside.length > 0
  const all = list.data ?? NO_ROWS
  const [late, setLate] = useState(firstLate)
  const batches = late ? all.filter(isLate) : all
  const open = (late && !batches.some((b) => b.number === number) ? null : number) ?? batches[0]?.number ?? null
  const load = useLoad(() => (open == null ? Promise.resolve(null) : withRaised(open)), String(open))
  const { reload: reloadList } = list
  const { reload: reloadBatch } = load
  const { reload: reloadLate } = lateRows
  const reload = useCallback(() => Promise.all([reloadList(), reloadBatch(), reloadLate()]), [reloadList, reloadBatch, reloadLate])
  useViewReload(reload)
  const batch = load.data
  const rows = useMemo(() => (isOutside ? outside : withVillage(batch?.villages ?? NO_ROWS)), [batch, isOutside, outside])
  const table = useListView(rows, { values: VILLAGE_VALUES, sort: FIRST_SORT, find })
  const { onExport, exporting } = useExport(() => (isOutside ? { url: '/submissions/follow-up/excel', name: 'follow_up.xlsx' } : { url: `/submissions/batches/${open}/excel`, name: batch.excel_filename }))
  const openBatch = (n) => { setOutsideAsked(false); onBatch(n) }

  return (
    <SubmissionsView filters={table.filters} load={list} flag={{ count: all.filter(isLate).length, words: 'to follow up', on: late, onToggle: () => setLate(!late) }} onExport={onExport} exporting={exporting} exportOff={!isOutside && !batch}>
      {batches.length === 0 && open == null && !outside.length && !canAct ? (
        <NothingHere title="No batches yet" />
      ) : (
        <div className="wk-work is-wide-list dta-inbox">
          <BatchList batches={batches} chosen={isOutside ? null : open} onOpen={openBatch} outside={outside.length} isOutside={isOutside} onOutside={() => setOutsideAsked(true)} onImport={canAct ? () => openPanel({ kind: 'import' }) : undefined} />
          {isOutside ? <OutsideCard villages={table.shown} total={outside.length} />
            : open == null ? <WorkCard label="Batch" className="dta-wide"><div className="dta-pad"><p className="dta-quiet">No batches yet</p></div></WorkCard>
            : batch ? <BatchCard key={batch.number} batch={batch} villages={table.shown} />
            : <WorkCard label={`Batch #${open}`} className="dta-wide"><div className="dta-pad"><HistoryState error={load.error} onRetry={load.reload} what="This batch" /></div></WorkCard>}
        </div>
      )}
    </SubmissionsView>
  )
}
