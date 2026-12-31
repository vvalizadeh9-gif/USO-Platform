import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import ArchivePage from './ArchivePage'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { BASE_VALUES, Chip, Fa, Outcome, RoundChip, SiteCell, WaitCell, siteColumn, waitLabel, waitScale } from './cells'
import KeepViews from './KeepViews'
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

const OPTIONS = [{ value: 'review', label: 'To review' }, { value: 'history', label: 'History' }]
const TITLE = 'Drive test review'
const SELECTS = [{ key: 'contractor', label: 'Contractor', all: 'All contractors', of: (row) => row.contractor }, BY_PROVINCE]
const DESC = ['waiting']
const FIRST_SORT = { key: 'waiting', dir: -1 }
const NO_ROWS = []
const DAY_MS = 86400000
const keyOf = (row) => row.work_item_id

/** Days a test waits for the review, since it was sent. */
const daysOf = (row) => (row.submitted_at ? (Date.now() - new Date(row.submitted_at).getTime()) / DAY_MS : null)

/** The Resolution 283 result of a sent test, in one word. */
const resultColumn = {
  key: 'result', label: 'Result', className: 'dta-c-villages',
  cell: (row) => {
    const { passed, total, unchecked } = resultOf(row)
    if (unchecked) return <Chip tone="soon">Not checked</Chip>
    return passed === total ? <Outcome good>Passed</Outcome> : <Outcome>{total - passed} failed</Outcome>
  },
}

/** Drive test review: what is with us now, and the past. */
export default function DriveTestReview({ view, onView, find, late }) {
  const views = { value: view, onChange: onView, options: OPTIONS }
  return (
    <KeepViews id={view === 'history' ? 'history' : 'now'}>
      {view === 'history' ? <ArchivePage of="tests" title={TITLE} views={views} find={find} /> : <ReviewPage views={views} find={find} late={late} />}
    </KeepViews>
  )
}

/** Review drive tests: the sent ones with their reports (UEP-83).
 * @param {{ views: object, find?: string, late?: boolean }} props */
function ReviewPage({ views, find, late }) {
  const readOnly = useReadOnly(FEATURE.DT_REVIEW)
  const allowed = useSla().dtReview
  const list = useLoad(() => api.get('/drive-test/tests', { params: { tab: 'review' } }).then((r) => r.data.rows.map((row) => ({ ...row, waiting: daysOf(row) }))), 'review', { memo: 'dt:review:review' })
  const rows = list.data ?? NO_ROWS
  const isLate = useCallback((row) => allowed != null && Math.floor(row.waiting ?? 0) > allowed, [allowed])
  const values = useMemo(() => ({ ...BASE_VALUES, contractor: (row) => row.contractor || '', result: (row) => { const r = resultOf(row); return r.passed - r.total - r.unchecked * 100 }, waiting: (row) => row.waiting ?? 0 }), [])
  const table = useListView(rows, { selects: SELECTS, values, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const { ticks, ticked, clear, toggle, toggleAll } = useTicks(rows, keyOf)
  const [openId, setOpenId] = useState(null)
  const decisions = useDecisions(list.reload)
  const { onExport, exporting } = useExport(() => listExport('dt-review', table.shown))
  const open = table.shown.find((row) => row.work_item_id === openId) ?? table.shown[0]
  const tests = ticked.length ? ticked : [open].filter(Boolean)

  const columns = useMemo(() => {
    const scale = waitScale(rows, (row) => row.waiting, () => allowed)
    const who = { ...siteColumn((row) => <RoundChip site={row} round={row.round} />), cell: (row) => <span className="dta-stack"><SiteCell site={row}><RoundChip site={row} round={row.round} /></SiteCell><small><Fa>{row.contractor}</Fa></small></span> }
    return [
      who, resultColumn,
      { key: 'waiting', label: waitLabel('Waiting', allowed), cell: (row) => <WaitCell days={row.waiting} allowed={allowed} scale={scale} /> },
    ]
  }, [rows, allowed])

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

  return (
    <DtAppPage title={TITLE} views={views} filters={table.filters} load={list} message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }} onExport={onExport} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 ? <NothingHere title="Nothing to review" /> : (
        <div className="wk-work dta-drive">
          <WorkCard label="Drive tests to review" head={<ListHead />}>
            <SortList label="Drive tests to review" rows={table.shown} rowKey={keyOf} columns={columns}
              sort={table.sort} onSort={table.onSort} leaving={decisions.leaving} empty="No sites match these filters."
              chosen={ticked.length ? null : open?.work_item_id} onChoose={(row) => setOpenId(row.work_item_id)}
              ticks={readOnly ? undefined : ticks} onTick={toggle} onTickAll={() => toggleAll(table.shown)} tickName={(row) => row.site_code} />
          </WorkCard>
          {tests.length > 0 && (
            <ReviewCard key={tests.map(keyOf).join()} tests={tests} readOnly={readOnly} busy={decisions.busy} onDrop={toggle} onClear={clear}
              onConfirm={() => review('Approved', null, `${names} confirmed as drive-tested`)}
              onSendBack={(reason) => review('Returned', reason, `${names} sent back: ${reason}`)} />
          )}
        </div>
      )}
    </DtAppPage>
  )
}
