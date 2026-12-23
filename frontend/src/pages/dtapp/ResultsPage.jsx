import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import { useTip } from '../../components/insights-kit/tip'
import { pressSort, sortedBy } from '../../components/work-kit/listSort'
import SortList from '../../components/work-kit/SortList'
import SplitBar from '../../components/work-kit/SplitBar'
import WorkCard from '../../components/work-kit/WorkCard'
import { BASE_VALUES, Chip, Fa, Outcome, PROVINCE_COLUMN, RoundChip, VILLAGES_COLUMN, siteColumn } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ResultsFoot from './ResultsFoot'
import { HistoryState } from './SiteHistory'
import { useDecisions } from './useDecisions'
import { useExport } from './useExport'
import { useLoad } from './useLoad'
import { useRadioKeys } from './useRadioKeys'
import { FEATURE } from '../../lib/access'
import { useReadOnly } from './useReadOnly'
import { useTicks } from './useTicks'
import { matchesFind, plural, shortDay, timeLeft } from './words'

const VIEWS = [{ value: 'decide', label: 'To decide' }, { value: 'open', label: 'Open' }, { value: 'done', label: 'Done' }]
/** View -> the server's name for it. */
const STATUS = { decide: 'to_decide', open: 'open', done: 'completed' }
const EMPTY = { decide: 'Contractors have sent no new results.', open: 'No health check is with a contractor.', done: 'No batch is done yet.' }
const NO_ROWS = []
const keyOf = (site) => site.task_id
const STATE_ORDER = { to_decide: 0, pending: 1, decided: 2 }
const VALUES = {
  ...BASE_VALUES,
  result: (site) => `${STATE_ORDER[site.state]}${site.result ?? ''}`,
  sent: (site) => site.submitted_at || '',
}

const partsOf = (counts) => [
  { tone: 'good', count: counts.ready, words: 'ready' },
  { tone: 'bad', count: counts.not_ready, words: 'not ready' },
  { tone: 'start', count: counts.pending, words: 'waiting' },
]

function BatchDue({ batch }) {
  if (batch.completed_at) return <span className="dta-quiet">Done</span>
  const left = timeLeft(batch.due_at)
  if (!left) return null
  // beside a round there is room for the short form only
  const text = batch.round > 1 ? left.text.replace(/ days? /, ' d ') : left.text
  return left.late ? <Chip tone="bad">{text}</Chip> : <span className="dta-quiet">{text}</span>
}

function BatchRow({ batch, chosen, onOpen }) {
  const tip = useTip()
  const parts = partsOf(batch.counts)
  const total = parts.reduce((n, part) => n + part.count, 0)
  return (
    <button type="button" role="option" aria-selected={chosen} tabIndex={chosen ? 0 : -1} onClick={() => onOpen(batch.id)}>
      <span className="dta-line"><b>{batch.code}</b>{batch.round > 1 && <Chip>Round {batch.round}</Chip>}<BatchDue batch={batch} /></span>
      <span className="dta-line is-under">
        <span className="dta-bar-tip" {...tip({ rows: parts.map((part) => ({ label: `${part.count} ${part.words}` })) })}><SplitBar parts={parts} /></span>
        <span>{batch.counts.to_decide ? `${batch.counts.to_decide} to decide` : plural(total, 'site')}</span>
      </span>
    </button>
  )
}

function BatchList({ batches, chosen, onOpen }) {
  const onKeyDown = useRadioKeys('option')
  return (
    <WorkCard label="Batches">
      <div className="dta-batches" role="listbox" aria-label="Batches" onKeyDown={onKeyDown}>
        {batches.map((batch) => <BatchRow key={batch.id} batch={batch} chosen={batch.id === chosen} onOpen={onOpen} />)}
      </div>
    </WorkCard>
  )
}

function Result({ site }) {
  if (!site.result) return <span className="dta-quiet">With the contractor</span>
  const decided = site.decision && (site.result === 'Ready' ? 'Sent to drive test' : 'In the problematic basket')
  if (site.result === 'Ready') return <Outcome good note={decided}>Ready</Outcome>
  const why = site.not_normal.map((x) => [x.technology, x.comment].filter(Boolean).join(' ')).join(', ')
  return <Outcome note={decided || (why && <Fa>{why}</Fa>)}>Not ready</Outcome>
}

const COLUMNS = [
  siteColumn((site) => <RoundChip site={site} round={site.round} />), VILLAGES_COLUMN, PROVINCE_COLUMN,
  { key: 'result', label: 'Result', cell: (site) => <Result site={site} /> },
  { key: 'sent', label: 'Sent', className: 'dta-c-day', cell: (site) => (site.submitted_at ? shortDay(site.submitted_at) : '') },
]

const loadCategories = () => api.get('/reference/problem-categories').then((r) => r.data.filter((c) => c.active !== false))

/** One batch: its sites, and the decision on the ticked ones. */
function BatchCard({ batch, sites, load, sort, onSort, decisions, readOnly }) {
  const { busy, leaving, decide } = decisions
  const categories = useLoad(loadCategories, 'categories')
  const open = useMemo(() => sites.filter((site) => site.state === 'to_decide'), [sites])
  const { ticks, ticked, clear, toggle, toggleAll } = useTicks(open, keyOf)
  const canTick = useCallback((site) => site.state === 'to_decide', [])
  const parts = partsOf(batch.counts)
  const taskIds = [...ticks]

  const confirm = () => decide({
    keys: taskIds,
    call: async () => {
      const { data } = await api.post('/hc/results/confirm', { task_ids: taskIds })
      return { text: `${plural(taskIds.length, 'site')} ready for a drive test`, undoUrl: `/hc/results/confirm/${data.batch_id}/undo` }
    },
  })
  const send = (names) => decide({
    keys: taskIds,
    way: 'back',
    call: async () => {
      await api.post('/hc/results/review-bulk', { task_ids: taskIds, problem_categories: names })
      return { text: `${plural(taskIds.length, 'site')} sent to the problematic basket: ${names.join(', ')}` }
    },
  })

  return (
    <WorkCard label={`Batch ${batch.code}`} className="dta-wide"
      head={(
        <header className="dta-head">
          <div><h2>{batch.code}</h2><p>Assigned {shortDay(batch.assigned_at)}{batch.assigned_by ? ` by ${batch.assigned_by}` : ''}</p></div>
          {batch.round > 1 && <Chip>Round {batch.round}</Chip>}
          <span className="dta-legend">{parts.map((part) => <span key={part.tone}><i className={`is-${part.tone}`} />{part.count} {part.words}</span>)}</span>
        </header>
      )}
      foot={!readOnly && open.length > 0 && (
        <ResultsFoot sites={ticked} categories={categories.data ?? NO_ROWS} busy={busy} onClear={clear} onConfirm={confirm} onSend={send} />
      )}>
      {load.data ? (
        <SortList label={`Sites of ${batch.code}`} rows={sites} rowKey={keyOf} columns={COLUMNS} sort={sort} onSort={onSort} leaving={leaving}
          empty="No sites match these filters." ticks={readOnly || !open.length ? undefined : ticks} canTick={canTick} onTick={toggle}
          onTickAll={() => toggleAll(sites.filter(canTick))} tickName={(site) => site.site_code} onChoose={(site) => { if (!readOnly && canTick(site)) toggle(site) }} />
      ) : <div className="dta-pad"><HistoryState error={load.error} onRetry={load.reload} /></div>}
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
  const list = useLoad(() => api.get('/hc/batches', { params: { status: STATUS[view] } }).then((r) => r.data.rows), view)
  const all = list.data ?? NO_ROWS
  const lateCount = all.filter(isLate).length
  const batches = late ? all.filter(isLate) : all
  const batch = batches.find((b) => b.id === batchId) ?? batches[0] ?? null
  const load = useLoad(() => (batch ? api.get(`/hc/batches/${batch.id}`).then((r) => r.data) : Promise.resolve(null)), String(batch?.id))
  const decisions = useDecisions(() => Promise.all([list.reload(), load.reload()]))
  const { shown, sort, onSort } = useSites(load.data?.site_rows, find)
  const { onExport, exporting } = useExport(() => ({ url: `/hc/assignments/${batch.id}/export`, name: `${batch.code}.xlsx` }))

  return (
    <DtAppPage title="Health check results" views={{ value: view, onChange: onView, options: VIEWS }} load={list} message={decisions.message}
      filters={{ find, onFind: setFind, changed: Boolean(find || late), onClear: () => { setFind(''); setLate(false) } }}
      flag={{ count: lateCount, on: late, onToggle: () => setLate(!late) }} onExport={onExport} exporting={exporting} exportOff={!batch}>
      {!batch ? <NothingHere title="No batches here">{EMPTY[view]}</NothingHere> : (
        <div className="wk-work is-wide-list dta-inbox">
          <BatchList batches={batches} chosen={batch.id} onOpen={onBatch} />
          <BatchCard key={batch.id} batch={batch} sites={shown} load={load} sort={sort} onSort={onSort} decisions={decisions} readOnly={readOnly} />
        </div>
      )}
    </DtAppPage>
  )
}

const isLate = (batch) => !batch.completed_at && Boolean(timeLeft(batch.due_at)?.late)

/** The open batch's sites as the find field and the headers ask for them. */
function useSites(sites = NO_ROWS, find) {
  const [sort, setSort] = useState({ key: 'result', dir: 1 })
  const shown = useMemo(() => sortedBy(sites.filter((site) => matchesFind(site, find)), sort, VALUES), [sites, find, sort])
  return { shown, sort, onSort: (key) => setSort((old) => pressSort(old, key, ['villages', 'sent'])) }
}
