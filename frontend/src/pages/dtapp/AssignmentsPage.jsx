import { useMemo, useState } from 'react'
import SortList from '../../components/work-kit/SortList'
import SplitBar from '../../components/work-kit/SplitBar'
import WorkCard from '../../components/work-kit/WorkCard'
import { HISTORY } from './assignmentHistory'
import { PROCESS } from './assignProcess'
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
  on: (row) => row.assigned_at, back: (row) => row.back / Math.max(row.total, 1),
}
const keyOf = (row) => row.id
const isLate = (row) => row.owed > 0 && Boolean(timeLeft(row.due_at)?.late)

const columnsOf = (done) => [
  { key: 'code', label: 'Batch', className: 'dta-c-batch', cell: (row) => <b>{row.code}</b> },
  { key: 'contractor', label: 'Contractor', className: 'dta-c-con', cell: (row) => <Fa>{row.contractor}</Fa> },
  { key: 'on', label: 'Assigned', className: 'dta-c-date', cell: (row) => shortDay(row.assigned_at) },
  { key: 'by', label: 'By', className: 'dta-c-con', cell: (row) => <bdi>{row.assigned_by}</bdi> },
  { key: 'back', label: done, cell: (row) => <span className="dta-back"><SplitBar parts={row.parts} /><span>{row.back} of {row.total}</span></span> },
]

function Result({ state = { words: 'Waiting' } }) {
  if (state.good === undefined) return <span className="dta-quiet">{state.words}</span>
  return <Outcome good={state.good} icon={state.icon}>{state.words}</Outcome>
}

const wordsOf = (site) => site.state?.words ?? 'Waiting'
const SITE_VALUES = { ...BASE_VALUES, result: wordsOf }
const SITE_COLUMNS = [
  { ...siteColumn(), className: 'dta-b-site' }, { ...PROVINCE_COLUMN, className: undefined },
  { key: 'result', label: 'Result', className: 'dta-b-result', cell: (site) => <Result state={site.state} /> },
]
const SITE_SORT = { key: 'site', dir: 1 }

function TimeLeft({ batch, done }) {
  if (!batch.owed) return <span className="dta-quiet">{done}</span>
  const left = timeLeft(batch.due_at)
  if (!left) return null
  return left.late ? <Chip tone="bad">{left.text}</Chip> : <span className="dta-quiet">{left.text}</span>
}

/** The sites of one assignment, each with its result so far. */
function Batch({ batch, history }) {
  const detail = useLoad(() => history.sites(batch), `${batch.id}:${batch.back}`)
  const table = useListView(detail.data ?? NO_ROWS, { values: SITE_VALUES, sort: SITE_SORT })
  return (
    <WorkCard label={`Batch ${batch.code}`} className="dta-act"
      head={(
        <header className="dta-head">
          <h2>{batch.code}</h2><span className="dta-quiet">{plural(batch.total, 'site')}</span>
          <span className="is-end"><TimeLeft batch={batch} done={history.allDone} /></span>
        </header>
      )}>
      {detail.data
        ? <SortList label={`Sites of ${batch.code}`} rows={table.shown} rowKey={keyOf} columns={SITE_COLUMNS} sort={table.sort} onSort={table.onSort} />
        : <div className="dta-pad"><HistoryState error={detail.error} onRetry={detail.reload} /></div>}
    </WorkCard>
  )
}

/** Every assignment of one process: when, to whom, by whom, which sites, and
 * what came back. The newest first, from the moment it is assigned.
 * @param {{ process: 'hc' | 'dt', views: object, find?: string, late?: boolean }} props */
export default function AssignmentsPage({ process, views, find, late }) {
  const history = HISTORY[process]
  const list = useLoad(history.list, `assignments:${process}`, { memo: `dt:assignments:${process}` })
  const rows = list.data ?? NO_ROWS
  const columns = useMemo(() => columnsOf(history.done), [history])
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const [openId, setOpenId] = useState(null)
  const batch = useMemo(() => table.shown.find((row) => row.id === openId) ?? table.shown[0], [table.shown, openId])
  return (
    <DtAppPage title={PROCESS[process].title} views={views} filters={table.filters} load={list}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="No assignments yet" /> : (
        <div className="wk-work">
          <WorkCard label={history.label} head={<ListHead />}>
            <SortList label={history.label} rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort}
              empty="No assignments match these filters." chosen={batch?.id} onChoose={(row) => setOpenId(row.id)} />
          </WorkCard>
          {batch && <Batch key={batch.id} batch={batch} history={history} />}
        </div>
      )}
    </DtAppPage>
  )
}
