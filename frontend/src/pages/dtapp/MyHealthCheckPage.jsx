import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { useLeaveGuard } from '../../components/work-kit/useLeaveGuard'
import BatchTools from './BatchTools'
import { BASE_VALUES, Chip, Outcome, PROVINCE_COLUMN, RoundChip, siteColumn } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import HealthCheckForm, { SentCheck } from './HealthCheckForm'
import { useDecisions } from './useDecisions'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { timeLeft } from './words'

const OPTIONS = [{ value: 'todo', label: 'To do' }, { value: 'sent', label: 'Sent' }]
const EMPTY = {
  todo: ['No health checks to do', 'New sites appear here when they are assigned to you.'],
  sent: ['No results sent', 'Results you send appear here.'],
}
const SELECTS = [BY_PROVINCE]
const NO_ROWS = []
const keyOf = (task) => task.id
const VALUES = {
  ...BASE_VALUES,
  batch: (task) => task.batch.code,
  tech: (task) => task.requested_technologies.join(' '),
  due: (task) => task.batch.due_at || '9999',
  result: (task) => task.overall_result || '',
}
const FIRST_SORT = { todo: { key: 'due', dir: 1 }, sent: { key: 'batch', dir: -1 } }
const isLate = (task) => !task.overall_result && Boolean(timeLeft(task.batch.due_at)?.late)

/** Every site of the company's assignments, with its assignment. */
const loadTasks = () => api.get('/hc/my/assignments').then((r) => r.data.flatMap((batch) => batch.tasks.map((task) => ({
  ...task, requested_technologies: task.requested_technologies || [], batch,
}))))

function Due({ task }) {
  const left = timeLeft(task.batch.due_at)
  if (!left) return null
  return left.late ? <Chip tone="bad">{left.text}</Chip> : <span className="dta-quiet">{left.text}</span>
}

const lastColumn = {
  todo: { key: 'due', label: 'Due', cell: (task) => <Due task={task} /> },
  sent: { key: 'result', label: 'Result', cell: (task) => <Outcome good={task.overall_result === 'Ready'}>{task.overall_result === 'Ready' ? 'Ready' : 'Not ready'}</Outcome> },
}
const columnsOf = (view) => [
  siteColumn((task) => <RoundChip site={task} round={task.round_no} />),
  { key: 'batch', label: 'Batch', className: 'dta-c-batch', cell: (task) => task.batch.code },
  PROVINCE_COLUMN,
  { key: 'tech', label: 'Technology', className: 'dta-c-con', cell: (task) => task.requested_technologies.join(', ') },
  lastColumn[view],
]

/** A contractor's health checks: choose a site, say for each technology if it
 * is normal, send (UEP-83).
 * @param {{ view: 'todo' | 'sent', onView: Function, taskId?: number, batchId?: number, find?: string }} props */
export default function MyHealthCheckPage({ view, onView, taskId, batchId, find }) {
  const list = useLoad(loadTasks, 'mine', { memo: 'dt:my-health-checks' })
  const all = list.data ?? NO_ROWS
  const rows = useMemo(() => all.filter((task) => Boolean(task.overall_result) === (view === 'sent')), [all, view])
  const table = useListView(rows, { selects: SELECTS, values: VALUES, sort: FIRST_SORT[view], isLate, find })
  const [openId, setOpenId] = useState(taskId ?? null)
  const [answers, setAnswers] = useState({})
  const decisions = useDecisions(list.reload)
  const task = table.shown.find((row) => row.id === openId) ?? table.shown.find((row) => row.batch.id === batchId) ?? table.shown[0] ?? null
  const columns = useMemo(() => columnsOf(view), [view])
  const isDirty = useCallback(() => Object.values(answers).some((form) => Object.values(form).some((answer) => answer.result)), [answers])
  const { leave, dialog } = useLeaveGuard(isDirty, { title: 'Leave these results?' })

  const forget = (id) => setAnswers((old) => Object.fromEntries(Object.entries(old).filter(([key]) => Number(key) !== id)))
  const send = async (technologyResults) => {
    const sent = await decisions.decide({
      keys: [task.id],
      call: async () => {
        await api.post(`/hc/tasks/${task.id}/result`, { technology_results: technologyResults })
        const ready = technologyResults.every((row) => row.result === 'Normal')
        return { text: `${task.site_code} sent: ${ready ? 'ready' : 'not ready'}` }
      },
    })
    if (sent) forget(task.id)
  }
  const [title, words] = EMPTY[view]

  return (
    <DtAppPage title="Health check" views={{ value: view, onChange: (next) => leave(() => onView(next)), options: OPTIONS }} filters={table.filters} load={list} message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title={title}>{words}</NothingHere> : (
        <div className="wk-work">
          <WorkCard label={view === 'todo' ? 'Health checks to do' : 'Results sent'} head={<ListHead />}
            foot={view === 'todo' && task && <BatchTools batch={task.batch} decisions={decisions} />}>
            <SortList label={view === 'todo' ? 'Health checks to do' : 'Results sent'} rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort}
              leaving={decisions.leaving} empty="No sites match these filters." chosen={task?.id} onChoose={(row) => setOpenId(row.id)} />
          </WorkCard>
          {task && (view === 'todo' ? (
            <HealthCheckForm key={task.id} task={task} answers={answers[task.id] ?? {}} busy={decisions.busy} onSend={send}
              onAnswer={(form) => setAnswers((old) => ({ ...old, [task.id]: form }))} />
          ) : <SentCheck key={task.id} task={task} />)}
        </div>
      )}
      {dialog}
    </DtAppPage>
  )
}
