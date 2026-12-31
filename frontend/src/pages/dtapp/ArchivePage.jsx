import api from '../../api/client'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { BASE_VALUES, Fa, Outcome, PROVINCE_COLUMN, RoundChip, siteColumn } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { listExport, useExport } from './useExport'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { shortDay } from './words'

/** A site can be ready and still have been sent to a team. */
const isProblem = (row) => row.overall_result !== 'Ready' || row.problem_categories.length > 0
const contractorOf = (row) => row.contractor ?? row.contractor_name ?? ''
const SELECTS = [{ key: 'contractor', label: 'Contractor', all: 'All contractors', of: contractorOf }, BY_PROVINCE]
const VALUES = { ...BASE_VALUES, contractor: contractorOf, on: (row) => row.submitted_at ?? row.completed_at ?? '', out: (row) => row.outcome ?? row.problem_categories.join(', ') }
const FIRST_SORT = { key: 'on', dir: -1 }
const DESC = ['on']
const NO_ROWS = []

const contractorColumn = { key: 'contractor', label: 'Contractor', className: 'dta-c-con', cell: (row) => <Fa>{contractorOf(row)}</Fa> }
const dayColumn = { key: 'on', label: 'Sent', className: 'dta-c-date', cell: (row) => shortDay(row.submitted_at ?? row.completed_at) }

/** The two archives: reviewed drive tests, and the problems found so far. */
const ARCHIVE = {
  tests: {
    label: 'Reviewed drive tests',
    load: () => api.get('/drive-test/tests', { params: { tab: 'reviewed' } }).then((r) => r.data.rows),
    key: (row) => row.drive_test_id ?? `site-${row.work_item_id}`,
    columns: [siteColumn((row) => <RoundChip site={row} round={row.round} />), PROVINCE_COLUMN, contractorColumn, dayColumn,
      { key: 'out', label: 'Outcome', cell: (row) => (row.outcome === 'DT done' ? <Outcome good>Drive-tested</Outcome> : <Outcome icon="back">Sent back</Outcome>) }],
  },
  problems: {
    label: 'Past problems',
    load: () => api.get('/hc/results', { params: { reviewed: true, limit: 500 } }).then((r) => r.data.filter(isProblem)),
    key: (row) => row.task_id,
    columns: [siteColumn((row) => <RoundChip site={row} round={row.round_no} />), PROVINCE_COLUMN, contractorColumn, dayColumn,
      { key: 'out', label: 'Problem', cell: (row) => row.problem_categories.join(', ') || 'Not ready' }],
  },
}

/** What is over on a page: the last tab of Drive test review and of
 * Problematic sites.
 * @param {{ of: 'tests' | 'problems', title: string, views: object, find?: string }} props */
export default function ArchivePage({ of, title, views, find }) {
  const { label, load, key, columns } = ARCHIVE[of]
  const list = useLoad(load, of, { memo: `dt:history:${of}` })
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, find })
  const { onExport, exporting } = useExport(() => listExport('dt-reviewed', table.shown))
  return (
    <DtAppPage title={title} views={views} filters={table.filters} load={list} onExport={of === 'tests' ? onExport : undefined} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 ? <NothingHere title="No history" /> : (
        <div className="wk-work dta-one">
          <WorkCard label={label} head={<ListHead />}>
            <SortList label={label} rows={table.shown} rowKey={key} columns={columns} sort={table.sort} onSort={table.onSort} empty="No sites match these filters." />
          </WorkCard>
        </div>
      )}
    </DtAppPage>
  )
}
