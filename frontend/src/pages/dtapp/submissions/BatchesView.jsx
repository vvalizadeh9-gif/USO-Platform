import { useCallback, useMemo } from 'react'
import WorkCard from '../../../components/work-kit/WorkCard'
import { NothingHere } from '../DtAppPage'
import { HistoryState } from '../SiteHistory'
import { useExport } from '../useExport'
import { BY_PROVINCE, useListView } from '../useListView'
import { useLoad } from '../useLoad'
import * as api from './api'
import BatchCard from './BatchCard'
import BatchList from './BatchList'
import SubmissionsView from './SubmissionsView'
import ViewTabs from './ViewTabs'
import { useSubmissions, useViewReload } from './submissionsContext'
import { VILLAGE_VALUES, withVillage } from './VillageCells'

const NO_ROWS = []
const SELECTS = [BY_PROVINCE]
const FIRST_SORT = { key: 'site', dir: 1 }

/** Batches: all of them at the left, the open one at the right (UEP-83).
 * @param {{ number?: number, onBatch: (number: number) => void, find?: string }} props */
export default function BatchesView({ number, onBatch, find }) {
  const { canAct, openPanel } = useSubmissions()
  const list = useLoad(() => api.fetchBatches().then((d) => d.rows), 'batches')
  const batches = list.data ?? NO_ROWS
  const open = number ?? batches[0]?.number ?? null
  const load = useLoad(() => (open == null ? Promise.resolve(null) : api.fetchBatch(open)), String(open))
  const { reload: reloadList } = list
  const { reload: reloadBatch } = load
  const reload = useCallback(() => Promise.all([reloadList(), reloadBatch()]), [reloadList, reloadBatch])
  useViewReload(reload)
  const batch = load.data
  const rows = useMemo(() => withVillage(batch?.villages ?? NO_ROWS), [batch])
  const table = useListView(rows, { selects: SELECTS, values: VILLAGE_VALUES, sort: FIRST_SORT, find })
  const { onExport, exporting } = useExport(() => ({ url: `/submissions/batches/${open}/excel`, name: batch.excel_filename }))
  const onImport = canAct ? () => openPanel({ kind: 'import' }) : undefined

  return (
    <SubmissionsView filters={table.filters} load={list} onExport={onExport} exporting={exporting} exportOff={!batch}>
      {batches.length === 0 && open == null ? (
        <NothingHere head={<ViewTabs />} title="No batches yet">
          The first batch starts as a draft in Ready.{onImport && <> <button type="button" className="wk-link" onClick={onImport}>Import past batches</button></>}
        </NothingHere>
      ) : (
        <div className="wk-work is-wide-list dta-inbox">
          <BatchList batches={batches} chosen={open} onOpen={onBatch} onImport={onImport} />
          {batch
            ? <BatchCard key={batch.number} batch={batch} villages={table.shown} />
            : <WorkCard label={`Batch #${open}`} className="dta-wide"><div className="dta-pad"><HistoryState error={load.error} onRetry={load.reload} what="This batch" /></div></WorkCard>}
        </div>
      )}
    </SubmissionsView>
  )
}
