import { shamsiDay } from '../../../lib/shamsi'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { PROVINCE_COLUMN, siteColumn } from '../cells'
import { NothingHere } from '../DtAppPage'
import { useExport } from '../useExport'
import { BY_PROVINCE, useListView } from '../useListView'
import { useLoad } from '../useLoad'
import * as api from './api'
import { villageStatus } from './format'
import SubmissionsView from './SubmissionsView'
import ListHead from '../ListHead'
import { useViewReload } from './submissionsContext'
import { BatchLink, StateMark, VILLAGE_COLUMN, VILLAGE_ID_COLUMN, VILLAGE_VALUES, withVillage } from './VillageCells'

const NO_ROWS = []
/** From what needs somebody to what is finished. */
const ORDER = ['follow_up', 'ready', 'in_draft', 'waiting', 'in_mojri']
const NAMES = { follow_up: 'Follow up', ready: 'Ready to submit', in_draft: 'In a draft', waiting: 'Waiting for Mojri', in_mojri: 'In Mojri' }
const SELECTS = [{ key: 'status', label: 'State', all: 'All states', of: (row) => row.status, name: (status) => NAMES[status] ?? status }, BY_PROVINCE]
const VALUES = { ...VILLAGE_VALUES, state: (row) => ORDER.indexOf(row.status), batch: (row) => row.batch_number ?? 0, letter: (row) => row.mtn_letter_date || '' }
const FIRST_SORT = { key: 'state', dir: 1 }
const DESC = ['batch', 'letter']
const keyOf = (row) => row.village_id
const COLUMNS = [
  siteColumn(), VILLAGE_ID_COLUMN, VILLAGE_COLUMN, PROVINCE_COLUMN,
  { key: 'state', label: 'State', cell: (row) => <StateMark state={villageStatus(row)} /> },
  { key: 'batch', label: 'Batch', className: 'dta-c-no', cell: (row) => <BatchLink number={row.batch_number} none={row.outside_uep ? undefined : ''} /> },
  { key: 'letter', label: 'MTN letter', className: 'dta-c-con', cell: (row) => shamsiDay(row.mtn_letter_date) },
]

/** A coordinator who is not the owner reads where every drive-tested village
 * of their regions stands (UEP-21). */
export default function VillagesView({ find }) {
  const list = useLoad(() => api.fetchVillages().then((d) => withVillage(d.rows)), 'villages', { memo: 'dt:submission-villages' })
  useViewReload(list.reload)
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, find })
  const { onExport, exporting } = useExport(() => ({ url: '/submissions/share/excel', body: { village_ids: table.shown.map(keyOf) }, name: 'villages.xlsx' }))
  return (
    <SubmissionsView filters={table.filters} load={list} onExport={onExport} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 ? <NothingHere title="No villages yet">Villages of your regions appear here when their drive test is confirmed.</NothingHere> : (
        <div className="wk-work dta-one">
          <WorkCard label="Your villages" head={<ListHead />}>
            <SortList label="Your villages" rows={table.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort} empty="No villages match these filters." />
          </WorkCard>
        </div>
      )}
    </SubmissionsView>
  )
}
