import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import { useReportUploads } from '../../components/report-check/useReportUploads'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { useLeaveGuard } from '../../components/work-kit/useLeaveGuard'
import { submitDriveTest } from '../../lib/driveTestSubmit'
import { missingReports } from '../../lib/villageReport'
import { formatDtDate, tehranDayOf } from '../../lib/dtDate'
import { BASE_VALUES, Chip, VILLAGES_COLUMN, siteColumn } from './cells'
import DriveTestForm, { EMPTY_FORM, SentTest } from './DriveTestForm'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { useDecisions } from './useDecisions'
import { BY_PROVINCE, useListView } from './useListView'
import { ANSWERS, answerOf } from './sentAnswer'
import { useLoad } from './useLoad'
import { DueChip } from './DueChip'
import { daysLeft } from './driveTestDue'

const OPTIONS = [{ value: 'todo', label: 'To do' }, { value: 'sent', label: 'Sent' }]
const EMPTY = {
  todo: ['No drive tests to do', 'New sites appear here when they are assigned to you.'],
  sent: ['No drive tests sent yet', 'Every drive test you send stays here, with its SSV files and the answer.'],
}
/** View -> the server's name for it. */
const TAB = { todo: 'todo', sent: 'submitted' }
const STATUS_NAMES = { with_contractor: 'New', sent_back: 'Sent back' }
const BY_STATUS = { key: 'status', label: 'State', all: 'New and sent back', of: (row) => row.status, name: (value) => STATUS_NAMES[value] ?? value }
const BY_ANSWER = { key: 'answer', label: 'Answer', all: 'All answers', of: answerOf, name: (value) => ANSWERS[value].name }
const SELECTS = { todo: [BY_STATUS, BY_PROVINCE], sent: [BY_ANSWER, BY_PROVINCE] }
const VALUES = { ...BASE_VALUES, tech: (row) => (row.requested_technologies || []).join(' '), due: (row) => daysLeft(row) ?? Number.MAX_SAFE_INTEGER, date: (row) => row.submitted_at || '', answer: (row) => Object.keys(ANSWERS).indexOf(answerOf(row)) }
const FIRST_SORT = { todo: { key: 'due', dir: 1 }, sent: { key: 'date', dir: -1 } }
const NO_ROWS = []
/** A site that came back is sent again, so what was sent goes by its test. */
const keyOf = { todo: (row) => row.work_item_id, sent: (row) => row.drive_test_id }
const isLate = (row) => (daysLeft(row) ?? 0) < 0
const isTyped = (form) => Boolean(form.date || form.comment || form.cannot)

/** How many of a site's villages have a report that passed. */
function PassedCell({ row, reports }) {
  const villages = row.villages ?? []
  const passed = villages.length - missingReports(villages, reports, row.ssv_kept).length
  return <span className={passed && passed === villages.length ? 'dta-all' : undefined}>{passed} of {villages.length}</span>
}

const AnswerCell = ({ row }) => <span className="wk-state"><i className={`wk-key is-${ANSWERS[answerOf(row)].tone}`} />{ANSWERS[answerOf(row)].name}</span>

const columnsOf = (view, reportsOf) => (view === 'sent' ? [
  siteColumn(),
  { key: 'date', label: 'Sent on', className: 'dta-c-tested', cell: (row) => formatDtDate(tehranDayOf(row.submitted_at)) },
  { key: 'answer', label: 'Answer', className: 'dta-c-answer', cell: (row) => <AnswerCell row={row} /> },
] : [
  { ...siteColumn((row) => row.status === 'sent_back' && <Chip title={row.sent_back_comment || undefined}>Sent back</Chip>), className: 'dta-c-note' },
  { ...VILLAGES_COLUMN, label: 'Passed', cell: (row) => <PassedCell row={row} reports={reportsOf(row)} /> },
  { key: 'due', label: 'Due', cell: (row) => <DueChip row={row} /> },
])

/** A contractor's drive tests: choose a site, give the date and one SSV
 * report per village, send for approval (UEP-83).
 * @param {{ view: 'todo' | 'sent', onView: Function, itemId?: number, status?: string, late?: boolean, find?: string }} props */
export default function MyDriveTestsPage({ view, onView, itemId, status, late, find }) {
  const list = useLoad(() => api.get('/drive-tests/my/queue', { params: { tab: TAB[view] } }).then((r) => r.data), view, { memo: `dt:my-tests:${view}` })
  const rows = list.data ?? NO_ROWS
  const picked = useMemo(() => (STATUS_NAMES[status] ? { status } : {}), [status])
  const table = useListView(rows, { selects: SELECTS[view], values: VALUES, sort: FIRST_SORT[view], isLate: view === 'todo' ? isLate : undefined, find, late, picked })
  const [openId, setOpenId] = useState(itemId ?? null)
  const [forms, setForms] = useState({})
  const uploads = useReportUploads()
  const decisions = useDecisions(list.reload)
  const idOf = keyOf[view]
  const row = table.shown.find((x) => idOf(x) === openId) ?? table.shown[0] ?? null
  const columns = columnsOf(view, (x) => uploads.of(x.work_item_id, x.ssv_ready))
  const isDirty = useCallback(() => uploads.busy || Object.values(forms).some(isTyped), [forms, uploads.busy])
  const { leave, dialog } = useLeaveGuard(isDirty, { title: 'Leave this drive test?' })

  const change = (id, patch) => setForms((old) => ({ ...old, [id]: { ...EMPTY_FORM, ...old[id], ...patch } }))
  const finish = async (step) => {
    const id = row.work_item_id
    if (await decisions.decide({ keys: [id], ...step })) {
      setForms((old) => ({ ...old, [id]: EMPTY_FORM }))
      uploads.forget(id)
    }
  }
  const send = (payload) => finish({
    call: async () => {
      await submitDriveTest(row.work_item_id, payload)
      return { text: `${row.site_code} is sent for approval. You can see it in Sent.` }
    },
  })
  const giveBack = (reason) => finish({
    way: 'back',
    call: async () => {
      await api.post(`/work-items/${row.work_item_id}/return-to-coordinator`, { reason })
      return { text: `${row.site_code} went back to the coordinator` }
    },
  })
  const [title, words] = EMPTY[view]

  return (
    <DtAppPage title="Drive tests" views={{ value: view, onChange: (next) => leave(() => onView(next)), options: OPTIONS }} filters={table.filters} load={list} message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title={title}>{words}</NothingHere> : (
        <div className="wk-work dta-drive">
          <WorkCard label={view === 'todo' ? 'Drive tests to do' : 'Drive tests sent'} head={<ListHead />}>
            <SortList label={view === 'todo' ? 'Drive tests to do' : 'Drive tests sent'} rows={table.shown} rowKey={idOf} columns={columns} sort={table.sort} onSort={table.onSort}
              leaving={decisions.leaving} empty="No sites match these filters." chosen={row ? idOf(row) : null} onChoose={(x) => setOpenId(idOf(x))} />
          </WorkCard>
          {row && (view === 'todo' ? (
            <DriveTestForm key={row.work_item_id} row={row} form={forms[row.work_item_id] ?? EMPTY_FORM} reports={uploads.of(row.work_item_id, row.ssv_ready)} busy={decisions.busy}
              onAddReport={(villageId, file) => uploads.add(row.work_item_id, villageId, file)} onRetryReport={(villageId) => uploads.retry(row.work_item_id, villageId)} onRemoveReport={(villageId, report) => uploads.remove(row.work_item_id, villageId, report)}
              onChange={(patch) => change(row.work_item_id, patch)} onSend={send} onGiveBack={giveBack} />
          ) : <SentTest key={row.drive_test_id} row={row} />)}
        </div>
      )}
      {dialog}
    </DtAppPage>
  )
}
