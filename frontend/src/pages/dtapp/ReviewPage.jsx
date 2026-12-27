import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { BASE_VALUES, Chip, Fa, PROVINCE_COLUMN, RoundChip, VILLAGES_COLUMN, WaitCell, siteColumn, waitLabel, waitScale } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { resultOf } from './reportRows'
import ReviewCard from './ReviewCard'
import { useDecisions } from './useDecisions'
import { listExport, useExport } from './useExport'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { FEATURE } from '../../lib/access'
import { useReadOnly } from './useReadOnly'
import { useSla } from './useSla'
import { useTicks } from './useTicks'
import { plural } from './words'

const OPTIONS = [{ value: 'review', label: 'To review' }, { value: 'with', label: 'With contractors' }]
const EMPTY = {
  review: ['Nothing to review', 'Contractors have sent no new drive tests.'],
  with: ['No drive tests are out', 'Every drive test has come back.'],
}
const SELECTS = [{ key: 'contractor', label: 'Contractor', all: 'All contractors', of: (row) => row.contractor }, BY_PROVINCE]
const DESC = ['villages', 'waiting']
const FIRST_SORT = { key: 'waiting', dir: -1 }
const NO_ROWS = []
const DAY_MS = 86400000
const keyOf = (row) => row.work_item_id

/** Days a list row waits: for the review since it was sent, for the
 * contractor since it was assigned. */
const daysOf = (view, row) => {
  if (view === 'with') return row.aging_days
  return row.submitted_at ? (Date.now() - new Date(row.submitted_at).getTime()) / DAY_MS : null
}

const contractorColumn = { key: 'contractor', label: 'Contractor', className: 'dta-c-con', cell: (row) => <Fa>{row.contractor}</Fa> }

/** The Resolution 283 result of a sent test, in one word. */
const resultColumn = {
  key: 'result', label: 'Result', className: 'dta-c-villages',
  cell: (row) => {
    const { passed, total, unchecked } = resultOf(row)
    if (unchecked) return <Chip tone="soon">Not checked</Chip>
    return passed === total ? <span className="dta-all">Passed</span> : <Chip tone="bad">{total - passed} failed</Chip>
  },
}

/** Review drive tests: the sent ones with their reports, and those still with
 * contractors (UEP-83). @param {{ view: 'review' | 'with', onView: Function, find?: string, late?: boolean }} props */
export default function ReviewPage({ view, onView, find, late }) {
  const readOnly = useReadOnly(FEATURE.DT_REVIEW)
  const sla = useSla()
  const allowed = view === 'review' ? sla.dtReview : sla.dtTest
  const list = useLoad(() => api.get('/drive-test/tests', { params: { tab: view } }).then((r) => r.data.rows.map((row) => ({ ...row, waiting: daysOf(view, row) }))), view, { memo: `dt:review:${view}` })
  const rows = list.data ?? NO_ROWS
  const isLate = useCallback((row) => allowed != null && Math.floor(row.waiting ?? 0) > allowed, [allowed])
  const values = useMemo(() => ({ ...BASE_VALUES, contractor: (row) => row.contractor || '', result: (row) => { const r = resultOf(row); return r.passed - r.total - r.unchecked * 100 }, waiting: (row) => row.waiting ?? 0 }), [])
  const table = useListView(rows, { selects: SELECTS, values, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const { ticks, ticked, clear, toggle, toggleAll } = useTicks(rows, keyOf)
  const [openId, setOpenId] = useState(null)
  const decisions = useDecisions(list.reload)
  const { onExport, exporting } = useExport(() => listExport(`dt-${view}`, table.shown))
  const deciding = view === 'review' && !readOnly
  const open = table.shown.find((row) => row.work_item_id === openId) ?? table.shown[0]
  const tests = ticked.length ? ticked : [open].filter(Boolean)

  const columns = useMemo(() => {
    const scale = waitScale(rows, (row) => row.waiting, () => allowed)
    const place = view === 'with' ? [VILLAGES_COLUMN, PROVINCE_COLUMN, contractorColumn] : [resultColumn]
    return [
      siteColumn((row) => <RoundChip site={row} round={row.round} />), ...place,
      { key: 'waiting', label: waitLabel('Waiting', allowed), cell: (row) => <WaitCell days={row.waiting} allowed={allowed} scale={scale} /> },
    ]
  }, [rows, allowed, view])

  /** The server takes one site at a time. */
  const review = (decision, comment, text) => decisions.decide({
    keys: tests.map(keyOf),
    way: decision === 'Approved' ? 'on' : 'back',
    call: async () => {
      for (const test of tests) await api.post(`/drive-tests/${test.drive_test_id}/coordinator-review`, { decision, comment })
      return { text }
    },
  })
  const names = tests.length === 1 ? tests[0].site_code : plural(tests.length, 'site')
  const [title, words] = EMPTY[view]

  return (
    <DtAppPage title="Review drive tests" views={{ value: view, onChange: onView, options: OPTIONS }} filters={table.filters} load={list} message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }} onExport={onExport} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 ? <NothingHere title={title}>{words}</NothingHere> : (
        <div className={`wk-work ${view === 'with' ? 'dta-one' : 'dta-drive'}`}>
          <WorkCard label={view === 'review' ? 'Drive tests to review' : 'Drive tests with contractors'} head={<ListHead />}>
            <SortList label={view === 'review' ? 'Drive tests to review' : 'Drive tests with contractors'} rows={table.shown} rowKey={keyOf} columns={columns}
              sort={table.sort} onSort={table.onSort} leaving={decisions.leaving} empty="No sites match these filters."
              chosen={view === 'review' && !ticked.length ? open?.work_item_id : null} onChoose={view === 'review' ? (row) => setOpenId(row.work_item_id) : undefined}
              ticks={deciding ? ticks : undefined} onTick={toggle} onTickAll={() => toggleAll(table.shown)} tickName={(row) => row.site_code} />
          </WorkCard>
          {view === 'review' && tests.length > 0 && (
            <ReviewCard key={tests.map(keyOf).join()} tests={tests} readOnly={readOnly} busy={decisions.busy} onDrop={toggle} onClear={clear}
              onConfirm={() => review('Approved', null, `${names} confirmed as drive-tested`)}
              onSendBack={(reason) => review('Returned', reason, `${names} sent back: ${reason}`)} />
          )}
        </div>
      )}
    </DtAppPage>
  )
}
