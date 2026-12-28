import { useMemo, useState } from 'react'
import api from '../../api/client'
import SortList from '../../components/work-kit/SortList'
import SplitBar from '../../components/work-kit/SplitBar'
import WorkCard from '../../components/work-kit/WorkCard'
import { BASE_VALUES, Chip, Fa, Outcome, PROVINCE_COLUMN, siteColumn } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { HistoryState } from './SiteHistory'
import { useListView } from './useListView'
import { useLoad } from './useLoad'
import { plural, shortDay, timeLeft } from './words'

const NO_ROWS = []
const DESC = ['code', 'on', 'sites']
const FIRST_SORT = { key: 'on', dir: -1 }
const SELECTS = [{ key: 'contractor', label: 'Contractor', all: 'All contractors', of: (row) => row.contractor || '' }]
const VALUES = {
  code: (row) => row.id, contractor: (row) => row.contractor || '', by: (row) => row.assigned_by || '',
  on: (row) => row.created_at, sites: (row) => row.task_count, back: (row) => (row.sites_ready + row.sites_not_ready) / Math.max(row.task_count, 1),
}
const keyOf = (row) => row.id
/** The find field looks for a batch by its code, and by the sites in it. */
const load = () => api.get('/hc/assignments').then((r) => r.data.map((row) => ({ ...row, site_code: row.code, villages: row.site_codes.map((code) => ({ code })) })))
const isLate = (row) => row.sites_pending > 0 && Boolean(timeLeft(row.due_at)?.late)

const partsOf = (row) => [
  { tone: 'good', count: row.sites_ready, words: 'ready' },
  { tone: 'bad', count: row.sites_not_ready, words: 'not ready' },
  { tone: 'start', count: row.sites_pending, words: 'waiting' },
]

function Back({ row }) {
  const back = row.sites_ready + row.sites_not_ready
  return <span className="dta-back"><SplitBar parts={partsOf(row)} /><span>{back} of {row.task_count}</span></span>
}

const COLUMNS = [
  { key: 'code', label: 'Batch', className: 'dta-c-batch', cell: (row) => <b>{row.code}</b> },
  { key: 'contractor', label: 'Contractor', className: 'dta-c-con', cell: (row) => <Fa>{row.contractor}</Fa> },
  { key: 'on', label: 'Assigned', className: 'dta-c-date', cell: (row) => shortDay(row.created_at) },
  { key: 'by', label: 'By', className: 'dta-c-con', cell: (row) => <bdi>{row.assigned_by}</bdi> },
  { key: 'back', label: 'Results back', cell: (row) => <Back row={row} /> },
]

const SITE_VALUES = { ...BASE_VALUES, result: (task) => task.overall_result || '' }
const SITE_COLUMNS = [
  { ...siteColumn(), className: 'dta-b-site' }, { ...PROVINCE_COLUMN, className: undefined },
  { key: 'result', label: 'Result', className: 'dta-b-result', cell: (task) => (task.overall_result ? <Outcome good={task.overall_result === 'Ready'}>{task.overall_result === 'Ready' ? 'Ready' : 'Not ready'}</Outcome> : <span className="dta-quiet">Waiting</span>) },
]
const SITE_SORT = { key: 'site', dir: 1 }
const taskKey = (task) => task.id

/** The sites of one assignment, each with its result so far. */
function Batch({ batch }) {
  const detail = useLoad(() => api.get(`/hc/assignments/${batch.id}`).then((r) => r.data.tasks), String(batch.id))
  const table = useListView(detail.data ?? NO_ROWS, { values: SITE_VALUES, sort: SITE_SORT })
  const left = batch.sites_pending > 0 && timeLeft(batch.due_at)
  return (
    <WorkCard label={`Batch ${batch.code}`} className="dta-act"
      head={(
        <header className="dta-head">
          <h2>{batch.code}</h2><span className="dta-quiet">{plural(batch.task_count, 'site')}</span>
          <span className="is-end">{left ? (left.late ? <Chip tone="bad">{left.text}</Chip> : <span className="dta-quiet">{left.text}</span>) : <span className="dta-quiet">All results are back</span>}</span>
        </header>
      )}>
      {detail.data
        ? <SortList label={`Sites of ${batch.code}`} rows={table.shown} rowKey={taskKey} columns={SITE_COLUMNS} sort={table.sort} onSort={table.onSort} />
        : <div className="dta-pad"><HistoryState error={detail.error} onRetry={detail.reload} /></div>}
    </WorkCard>
  )
}

/** Every health check that was assigned: when, to whom, by whom, which sites,
 * and what came back. The newest first, from the moment it is assigned.
 * @param {{ views: object, find?: string, late?: boolean }} props */
export default function HcAssignmentsPage({ views, find, late }) {
  const list = useLoad(load, 'assignments', { memo: 'dt:hc-assignments' })
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const [openId, setOpenId] = useState(null)
  const batch = useMemo(() => table.shown.find((row) => row.id === openId) ?? table.shown[0], [table.shown, openId])
  return (
    <DtAppPage title="Health check assignment" views={views} filters={table.filters} load={list}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="No assignments yet">Every health check you assign appears here, with its sites and results.</NothingHere> : (
        <div className="wk-work">
          <WorkCard label="Health check assignments" head={<ListHead />}>
            <SortList label="Health check assignments" rows={table.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort}
              empty="No assignments match these filters." chosen={batch?.id} onChoose={(row) => setOpenId(row.id)} />
          </WorkCard>
          {batch && <Batch key={batch.id} batch={batch} />}
        </div>
      )}
    </DtAppPage>
  )
}
