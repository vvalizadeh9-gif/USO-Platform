import { useMemo, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import SortList from '../../components/work-kit/SortList'
import SplitBar from '../../components/work-kit/SplitBar'
import WorkCard from '../../components/work-kit/WorkCard'
import { HISTORY } from './assignmentHistory'
import { useAuth } from '../../context/AuthContext'
import { provinceName } from '../../lib/provinceNames'
import { PROCESS, mayMove } from './assignProcess'
import { Chip, Fa, Marks } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import MovePage from './MovePage'
import { HistoryState } from './SiteHistory'
import { useDecisions } from './useDecisions'
import { useOpenSite } from './sitePanelContext'
import { useListView } from './useListView'
import { useLoad } from './useLoad'
import { plural, shortDay, timeLeft } from './words'

const NO_ROWS = []
const DESC = ['on', 'sites', 'aging']
const FIRST_SORT = { key: 'on', dir: -1 }
const OPEN = 'With contractor'
const SELECTS = [
  { key: 'contractor', label: 'Contractor', all: 'All contractors', of: (row) => row.contractor || '' },
  { key: 'state', label: 'Status', all: 'All batches', of: (row) => (row.owed > 0 ? OPEN : 'Finished') },
]
const VALUES = {
  code: (row) => row.id, contractor: (row) => row.contractor || '', sites: (row) => row.total, aging: (row) => row.aging_days ?? -1,
  on: (row) => row.assigned_at, back: (row) => row.back / Math.max(row.total, 1),
}
const keyOf = (row) => row.id
const isLate = (row) => row.owed > 0 && Boolean(timeLeft(row.due_at)?.late)

/** How long the contractor has the batch, or had it. */
function Aging({ row }) {
  if (row.aging_days == null) return <span className="dta-quiet">Finished</span>
  const words = plural(row.aging_days, 'day')
  if (!row.owed) return <span className="dta-quiet">{words}</span>
  return isLate(row) ? <Chip tone="bad">{words}</Chip> : <b>{words}</b>
}

const COLUMNS = [
  { key: 'code', label: 'Batch', className: 'dta-c-batch', cell: (row) => <b>{row.code}</b> },
  { key: 'on', label: 'Date', className: 'dta-c-date', cell: (row) => shortDay(row.assigned_at) },
  { key: 'contractor', label: 'Contractor', className: 'dta-c-con', cell: (row) => <Fa>{row.contractor}</Fa> },
  { key: 'sites', label: 'Sites', className: 'dta-c-few', cell: (row) => row.total },
  { key: 'back', label: 'Result', cell: (row) => <Marks parts={row.parts} /> },
  { key: 'aging', label: 'Aging', className: 'dta-c-few is-wider', cell: (row) => <Aging row={row} /> },
]

/** How many sites are normal, how many are not, and how many we wait for. */
function Counts({ parts }) {
  return (
    <div className="dta-counts">
      <SplitBar parts={parts} />
      <ul>{parts.filter((part) => part.tone !== 'gone').map(({ words, count, tone }) => <li key={words} className={count ? `is-${tone}` : 'is-none'}><b>{count}</b>{words}</li>)}</ul>
    </div>
  )
}

/** Why a site is not right: the technology, the reason, and the remark. */
function Why({ why: { technology, reason, comment } }) {
  return <p>{technology && <Chip>{technology}</Chip>}<span>{reason && <b>{reason}</b>}{comment && <Fa>{comment}</Fa>}</span></p>
}

const SECTIONS = ['bad', 'start', 'work', 'good', 'gone']

/** The sites of one kind. A site that is not right says why. */
function Section({ part, sites, startsOpen }) {
  const [open, setOpen] = useState(startsOpen)
  const openSite = useOpenSite()
  if (!sites.length) return null
  return (
    <section className={`dta-kind is-${part.tone}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i aria-hidden="true" /><b>{part.words}</b><span>{sites.length}</span><Glyph name="chevron" size={16} />
      </button>
      {open && (
        <ul>
          {sites.map((site) => (
            <li key={site.id}>
              <span><button type="button" className="dta-code" onClick={() => openSite(site)}>{site.site_code}</button><span className="dta-quiet">{provinceName(site.province)}</span></span>
              {site.why?.map((why) => <Why key={why.technology ?? why.comment} why={why} />)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** One batch: its counts, then its sites by result, the ones not right first. */
function Batch({ batch, history, onMove }) {
  const detail = useLoad(() => history.sites(batch), `${batch.id}:${batch.back}`)
  const parts = SECTIONS.map((tone) => batch.parts.find((part) => part.tone === tone)).filter(Boolean)
  const sites = detail.data ?? NO_ROWS
  const waiting = sites.filter((site) => site.kind === 'start')
  const firstOpen = parts.find((part) => part.count > 0)?.tone
  return (
    <WorkCard label={`Batch ${batch.code}`} className="dta-act"
      head={(
        <header className="dta-batch-head">
          <div><h2>{batch.code}</h2>{batch.owed > 0 ? <Chip tone={isLate(batch) ? 'bad' : 'soon'}>{timeLeft(batch.due_at)?.text ?? OPEN}</Chip> : <Chip>Finished</Chip>}</div>
          <p><Fa>{batch.contractor}</Fa><span>{plural(batch.total, 'site')}</span><span>assigned by {batch.assigned_by}</span></p>
        </header>
      )}
      foot={onMove && waiting.length > 0 && (
        <button type="button" className="ik-second-button" onClick={() => onMove(batch, waiting)}>Move {plural(waiting.length, 'waiting site')}</button>
      )}>
      <Counts parts={batch.parts} />
      {detail.data
        ? parts.map((part) => <Section key={part.tone} part={part} sites={sites.filter((site) => site.kind === part.tone)} startsOpen={part.tone === 'bad' || part.tone === firstOpen} />)
        : <div className="dta-pad"><HistoryState error={detail.error} onRetry={detail.reload} /></div>}
    </WorkCard>
  )
}

/** Every batch of one process: when, to whom, how many sites, how long, and
 * what came back. The newest first, from the moment it is assigned. Sites that
 * a contractor still has can be moved from here.
 * @param {{ process: 'hc' | 'dt', views: object, find?: string, late?: boolean }} props */
export default function AssignmentsPage({ process, views, find, late }) {
  const history = HISTORY[process]
  const list = useLoad(history.list, `assignments:${process}`, { memo: `dt:assignments:${process}` })
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const [openId, setOpenId] = useState(null)
  const [moving, setMoving] = useState(null)
  const { say, message } = useDecisions(list.reload)
  const canMove = mayMove(useAuth().user)
  const batch = useMemo(() => table.shown.find((row) => row.id === openId) ?? table.shown[0], [table.shown, openId])
  if (moving) return <MovePage process={process} views={views} batch={moving} onLeave={(text) => { setMoving(null); list.reload(); if (text) say(text) }} />
  return (
    <DtAppPage title={PROCESS[process].title} views={views} filters={table.filters} load={list} message={message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="No assignments yet" /> : (
        <div className="wk-work dta-by-batch">
          <WorkCard label={history.label} className="dta-roomy" head={<ListHead />}>
            <SortList label={history.label} rows={table.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort}
              empty="No assignments match these filters." chosen={batch?.id} onChoose={(row) => setOpenId(row.id)} />
          </WorkCard>
          {batch && <Batch key={batch.id} batch={batch} history={history} onMove={canMove ? (of, sites) => setMoving({ ...of, waiting: sites }) : undefined} />}
        </div>
      )}
    </DtAppPage>
  )
}
