import { useMemo, useState } from 'react'
import api from '../../api/client'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { BASE_VALUES, Fa, Outcome, PROVINCE_COLUMN, RoundChip, siteColumn } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import KeepViews from './KeepViews'
import ListHead from './ListHead'
import MyActions from './MyActions'
import SitesHistory from './SitesHistory'
import { useDecisions } from './useDecisions'
import { listExport, useExport } from './useExport'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { shortDay } from './words'

const OPTIONS = [{ value: 'sites', label: 'Sites' }, { value: 'tests', label: 'Drive tests' }, { value: 'checks', label: 'Health checks' }, { value: 'mine', label: 'My actions' }]
/** A site can be ready and still have been sent to a team. */
const isProblem = (row) => row.overall_result !== 'Ready' || row.problem_categories.length > 0
const contractorOf = (row) => row.contractor ?? row.contractor_name ?? ''
const SELECTS = [{ key: 'contractor', label: 'Contractor', all: 'All contractors', of: contractorOf }, BY_PROVINCE]
const VALUES = { ...BASE_VALUES, contractor: contractorOf, on: (row) => row.submitted_at ?? row.completed_at ?? '', out: (row) => row.outcome ?? (isProblem(row) ? 'Problematic' : 'Ready') }
const FIRST_SORT = { key: 'on', dir: -1 }
const DESC = ['on']
const NO_ROWS = []

const contractorColumn = { key: 'contractor', label: 'Contractor', className: 'dta-c-con', cell: (row) => <Fa>{contractorOf(row)}</Fa> }
const dayColumn = { key: 'on', label: 'Sent', className: 'dta-c-date', cell: (row) => shortDay(row.submitted_at ?? row.completed_at) }

/** The two archives: reviewed drive tests, and decided health checks. */
const ARCHIVE = {
  tests: {
    label: 'Reviewed drive tests',
    load: () => api.get('/drive-test/tests', { params: { tab: 'reviewed' } }).then((r) => r.data.rows),
    key: (row) => row.drive_test_id ?? `site-${row.work_item_id}`,
    columns: [siteColumn((row) => <RoundChip site={row} round={row.round} />), PROVINCE_COLUMN, contractorColumn, dayColumn,
      { key: 'out', label: 'Outcome', cell: (row) => (row.outcome === 'DT done' ? <Outcome good>Drive-tested</Outcome> : <Outcome icon="back">Sent back</Outcome>) }],
  },
  checks: {
    label: 'Past health checks',
    load: () => api.get('/hc/results', { params: { reviewed: true, limit: 500 } }).then((r) => r.data),
    key: (row) => row.task_id,
    columns: [siteColumn((row) => <RoundChip site={row} round={row.round_no} />), PROVINCE_COLUMN, contractorColumn, dayColumn,
      { key: 'out', label: 'Result', cell: (row) => (isProblem(row) ? <Outcome note={row.problem_categories.join(', ')}>Problematic</Outcome> : <Outcome good>Ready</Outcome>) }],
  },
}

function ArchivePage({ view, views, find }) {
  const { label, load, key, columns } = ARCHIVE[view]
  const list = useLoad(load, view, { memo: `dt:history:${view}` })
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, find })
  const { onExport, exporting } = useExport(() => listExport('dt-reviewed', table.shown))
  return (
    <DtAppPage title="History" views={views} filters={table.filters} load={list} onExport={view === 'tests' ? onExport : undefined} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 ? <NothingHere title="No history">Nothing has been reviewed yet.</NothingHere> : (
        <div className="wk-work dta-one">
          <WorkCard label={label} head={<ListHead />}>
            <SortList label={label} rows={table.shown} rowKey={key} columns={columns} sort={table.sort} onSort={table.onSort} empty="No sites match these filters." />
          </WorkCard>
        </div>
      )}
    </DtAppPage>
  )
}

function MyActionsPage({ views }) {
  const decisions = useDecisions(async () => {})
  return (
    <DtAppPage title="History" views={views} message={decisions.message}>
      <MyActions busy={decisions.busy} onUndo={decisions.undo} />
    </DtAppPage>
  )
}

/** History: every site and its story, the reviewed drive tests, the past
 * health checks, and what you did, with Undo (UEP-83).
 * @param {{ view: 'sites' | 'tests' | 'checks' | 'mine', onView: Function, find?: string }} props */
export default function HistoryPage({ view, onView, find }) {
  const [firstFind] = useState(find)
  const views = useMemo(() => ({ value: view, onChange: onView, options: OPTIONS }), [view, onView])
  return (
    <KeepViews id={view}>
      {view === 'mine' ? <MyActionsPage views={views} />
        : view === 'sites' ? <SitesHistory views={views} find={firstFind} />
          : <ArchivePage key={view} view={view} views={views} find={firstFind} />}
    </KeepViews>
  )
}
