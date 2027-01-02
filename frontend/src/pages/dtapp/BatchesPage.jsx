import { useMemo } from 'react'
import { formatNumber } from '../../lib/numbers'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { Chip } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import { useListView } from './useListView'
import { shortDay, timeLeft } from './words'

const keyOf = (batch) => batch.id
const sentOf = (batch) => batch.done + batch.review
// What is still owed comes first, the earliest due day on top.
const urgency = (batch) => (batch.owed ? batch.due_at ?? '9998' : '9999')
const VALUES = { batch: (b) => b.id, on: (b) => b.assigned_at, sites: (b) => b.sites.length, done: sentOf, owed: (b) => b.owed, due: urgency }
const FIRST_SORT = { key: 'due', dir: 1 }
const DESC = ['batch', 'on', 'sites', 'done', 'owed']
const isLate = (batch) => batch.owed > 0 && Boolean(timeLeft(batch.due_at)?.late)
/** Found by its number, or by a site or a village in it. */
const findable = (batch) => ({ ...batch, site_code: batch.code, villages: batch.sites.flatMap((s) => [{ code: s.site_code }, ...s.villages]) })

function Due({ batch }) {
  if (!batch.owed) return <span className="dta-quiet">Done</span>
  const left = timeLeft(batch.due_at)
  if (!left) return null
  return left.late ? <Chip tone="bad">{left.text}</Chip> : <span className="dta-quiet">{left.text}</span>
}

const columnsOf = (onOpen) => [
  {
    key: 'batch', label: 'Batch', cell: (batch) => (
      <span className="dta-site">
        <button type="button" className="dta-code" onClick={(e) => { e.stopPropagation(); onOpen(batch) }}>{batch.code}</button>
        {batch.from_cpm && <Chip>New villages from CPM</Chip>}
      </span>
    ),
  },
  { key: 'on', label: 'Assigned', className: 'dta-c-date', cell: (batch) => shortDay(batch.assigned_at) },
  { key: 'sites', label: 'Sites', className: 'fx-c-days', cell: (batch) => <b>{formatNumber(batch.sites.length)}</b> },
  {
    key: 'done', label: 'Sent', cell: (batch) => (
      <span className="fx-share"><u><i style={{ width: `${(sentOf(batch) / batch.sites.length) * 100}%` }} /></u>{sentOf(batch)}</span>
    ),
  },
  { key: 'owed', label: 'To do', className: 'fx-c-days', cell: (batch) => batch.owed },
  { key: 'due', label: 'Due', className: 'dta-c-date', cell: (batch) => <Due batch={batch} /> },
]

/** The first page of a contractor's drive tests: what they were given, batch
 * by batch, with the numbers the PM sees (UEP-130).
 * @param {{ list: object, onOpen: (batch: object) => void, find?: string }} props */
export default function BatchesPage({ list, onOpen, find }) {
  const rows = useMemo(() => (list.data ?? []).map(findable), [list.data])
  const table = useListView(rows, { values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find })
  const columns = useMemo(() => columnsOf(onOpen), [onOpen])
  return (
    <DtAppPage title="Drive tests" filters={table.filters} load={list} what="Your batches"
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="No drive tests to do" /> : (
        <div className="wk-work dta-one">
          <WorkCard label="Batches">
            <SortList label="Batches" rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort} onChoose={onOpen} empty="No batches match." />
          </WorkCard>
        </div>
      )}
    </DtAppPage>
  )
}
