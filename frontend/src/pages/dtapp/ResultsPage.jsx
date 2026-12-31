import { useMemo, useState } from 'react'
import api from '../../api/client'
import WorkCard from '../../components/work-kit/WorkCard'
import { Chip, Fa, Marks } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import ResultsGroups from './ResultsGroups'
import { HistoryState } from './SiteHistory'
import { useDecisions } from './useDecisions'
import { useExport } from './useExport'
import { useLoad } from './useLoad'
import { useRadioKeys } from './useRadioKeys'
import { FEATURE } from '../../lib/access'
import { useReadOnly } from './useReadOnly'
import { useTicks } from './useTicks'
import { matchesFind, plural, shortDay, timeLeft } from './words'

const VIEWS = [{ value: 'decide', label: 'To decide' }, { value: 'done', label: 'History' }]
/** View -> the server's name for it. */
const STATUS = { decide: 'to_decide', done: 'completed' }
const NO_ROWS = []
const keyOf = (site) => site.task_id
const always = () => true

const partsOf = (counts) => [
  { tone: 'good', count: counts.ready, words: 'normal' },
  { tone: 'bad', count: counts.not_ready, words: 'not normal' },
]

function BatchDue({ batch }) {
  if (batch.completed_at) return <span className="dta-quiet">Done</span>
  const left = timeLeft(batch.due_at)
  return left && <span className={left.late ? 'dta-bad' : 'dta-quiet'}>{left.text}</span>
}

function BatchRow({ batch, chosen, onOpen }) {
  return (
    <button type="button" role="option" aria-selected={chosen} tabIndex={chosen ? 0 : -1} onClick={() => onOpen(batch.id)}>
      <span className="dta-line"><b>{batch.code}</b>{batch.round > 1 && <Chip>Round {batch.round}</Chip>}</span>
      <span className="dta-line"><Marks parts={partsOf(batch.counts)} /><BatchDue batch={batch} /></span>
    </button>
  )
}

function BatchList({ batches, chosen, onOpen }) {
  const onKeyDown = useRadioKeys('option')
  return (
    <WorkCard label="Batches" head={<ListHead />}>
      <div className="dta-batches" role="listbox" aria-label="Batches" onKeyDown={onKeyDown}>
        {batches.map((batch) => <BatchRow key={batch.id} batch={batch} chosen={batch.id === chosen} onOpen={onOpen} />)}
      </div>
    </WorkCard>
  )
}

const loadCategories = () => api.get('/reference/problem-categories').then((r) => r.data.filter((c) => c.active !== false))

/** One batch: its sites by result, and the decision on each kind. */
function BatchCard({ batch, sites, load, decisions, readOnly }) {
  const { busy, leaving, decide } = decisions
  const categories = useLoad(loadCategories, 'categories')
  const open = useMemo(() => sites.filter((site) => site.state === 'to_decide'), [sites])
  const ticking = useTicks(open, keyOf, undefined, always)

  const confirm = (chosen) => decide({
    keys: chosen.map(keyOf),
    call: async () => {
      const { data } = await api.post('/hc/results/confirm', { task_ids: chosen.map(keyOf) })
      return { text: `${plural(chosen.length, 'site')} sent to drive test`, undoUrl: `/hc/results/confirm/${data.batch_id}/undo` }
    },
  })
  const send = (chosen, names) => decide({
    keys: chosen.map(keyOf),
    way: 'back',
    call: async () => {
      await api.post('/hc/results/review-bulk', { task_ids: chosen.map(keyOf), problem_categories: names })
      return { text: `${plural(chosen.length, 'site')} sent to problematic: ${names.join(', ')}` }
    },
  })

  return (
    <WorkCard label={`Batch ${batch.code}`} className="dta-wide"
      head={(
        <header className="dta-batch-head">
          <div><h2>{batch.code}</h2>{batch.round > 1 && <Chip>Round {batch.round}</Chip>}</div>
          <p>{batch.contractor && <Fa>{batch.contractor}</Fa>}{batch.contractor ? <span>{plural(sites.length, 'site')}</span> : plural(sites.length, 'site')}<span>assigned {shortDay(batch.assigned_at)}{batch.assigned_by ? ` by ${batch.assigned_by}` : ''}</span></p>
        </header>
      )}>
      {load.data
        ? <ResultsGroups sites={sites} ticking={readOnly ? undefined : ticking} leaving={leaving} categories={categories.data ?? NO_ROWS} busy={busy} onConfirm={confirm} onSend={send} />
        : <div className="dta-pad"><HistoryState error={load.error} onRetry={load.reload} /></div>}
    </WorkCard>
  )
}

/** Health check results: the batches at the left, the open one and its
 * decision at the right (UEP-83).
 * @param {{ view: string, onView: Function, find?: string, late?: boolean, batchId: number | null, onBatch: (id: number) => void }} props */
export default function ResultsPage({ view, onView, find: firstFind = '', late: firstLate = false, batchId, onBatch }) {
  const readOnly = useReadOnly(FEATURE.HC_RESULTS)
  const [find, setFind] = useState(firstFind)
  const [late, setLate] = useState(firstLate)
  const list = useLoad(() => api.get('/hc/batches', { params: { status: STATUS[view] } }).then((r) => r.data.rows), view, { memo: `dt:hc-batches:${view}` })
  const all = list.data ?? NO_ROWS
  const lateCount = all.filter(isLate).length
  const batches = late ? all.filter(isLate) : all
  const batch = batches.find((b) => b.id === batchId) ?? batches[0] ?? null
  const load = useLoad(() => (batch ? api.get(`/hc/batches/${batch.id}`).then((r) => r.data) : Promise.resolve(null)), String(batch?.id))
  const decisions = useDecisions(() => Promise.all([list.reload(), load.reload()]))
  const shown = useMemo(() => (load.data?.site_rows ?? NO_ROWS).filter((site) => matchesFind(site, find)), [load.data, find])
  const { onExport, exporting } = useExport(() => ({ url: `/hc/assignments/${batch.id}/export`, name: `${batch.code}.xlsx` }))

  return (
    <DtAppPage title="Health check review" views={{ value: view, onChange: onView, options: VIEWS }} load={list} message={decisions.message}
      filters={{ find, onFind: setFind, changed: Boolean(find || late), onClear: () => { setFind(''); setLate(false) } }}
      flag={{ count: lateCount, on: late, onToggle: () => setLate(!late) }} onExport={onExport} exporting={exporting} exportOff={!batch}>
      {!batch ? <NothingHere title="No batches here" /> : (
        <div className="wk-work is-wide-list dta-inbox">
          <BatchList batches={batches} chosen={batch.id} onOpen={onBatch} />
          <BatchCard key={batch.id} batch={batch} sites={shown} load={load} decisions={decisions} readOnly={readOnly} />
        </div>
      )}
    </DtAppPage>
  )
}

const isLate = (batch) => !batch.completed_at && Boolean(timeLeft(batch.due_at)?.late)
