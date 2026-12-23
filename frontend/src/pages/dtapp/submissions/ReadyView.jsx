import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import CountUp from '../../../components/work-kit/CountUp'
import GrowBar from '../../../components/work-kit/GrowBar'
import ShamsiDateField from '../../../components/work-kit/ShamsiDateField'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { tehranTodayIso } from '../../../lib/dtDate'
import { shamsiDay, isoToDay, parseShamsiInput } from '../../../lib/shamsi'
import { BASE_VALUES, Facts, PROVINCE_COLUMN, siteColumn } from '../cells'
import { NothingHere } from '../DtAppPage'
import { useExport } from '../useExport'
import { BY_PROVINCE, useListView } from '../useListView'
import { useLoad } from '../useLoad'
import { plural, shortDay } from '../words'
import * as api from './api'
import { REASONS, cycleOf } from './format'
import { ShareButton } from './SharePanel'
import SubmissionsView from './SubmissionsView'
import { useSubmissions, useViewReload } from './submissionsContext'
import { useVillageTicks } from './useVillageTicks'
import VillagePicker from './VillagePicker'
import ViewTabs from './ViewTabs'

const NO_ROWS = []
const SELECTS = [BY_PROVINCE]
const keyOf = (site) => site.work_item_id
const canGo = (site) => site.villages.some((v) => v.ssv)
const reasonsOf = (site) => [...new Set(site.villages.map((v) => v.reason))]
const reasonWords = (site) => reasonsOf(site).map((reason) => REASONS[reason] ?? reason).join(', ')
const VALUES = { ...BASE_VALUES, villages: (site) => site.villages_ready, reason: reasonWords, done: (site) => site.dt_date || '' }
const DESC = ['villages', 'done']
const FIRST_SORT = { key: 'done', dir: -1 }
const REASON_OPTIONS = Object.entries(REASONS).map(([value, label]) => ({ value, label }))

/** The day of "New since", once it is a real day that is not in the future. */
const dayOf = (text) => {
  const day = parseShamsiInput(text)
  return day !== null && day <= isoToDay(tehranTodayIso()) ? text : ''
}

function NewSince({ on, value, onToggle, onChange }) {
  return (
    <div className="dta-since">
      <button type="button" className="dta-word" aria-expanded={on} onClick={onToggle}>
        New since{on ? '' : <>: <span>any day</span></>}<Glyph name={on ? 'close' : 'calendar'} size={16} />
      </button>
      {on && <ShamsiDateField bare label="New since" value={value} onChange={onChange} />}
    </div>
  )
}

/** The next batch: how the two weeks run, what is ticked, and its draft. */
function NextBatch({ sites, villageIds, busy, onDraft, onClear }) {
  const { summary, canAct, openPanel } = useSubmissions()
  const { cycle, owner, is_pm: isPM } = summary
  const { pct, due, line } = cycleOf(cycle)
  const n = villageIds.length
  const ownerFact = (
    <>{owner?.name || 'No owner'}{isPM && <button type="button" className="wk-link" onClick={() => openPanel({ kind: 'owner' })}>Change</button>}</>
  )
  return (
    <WorkCard label={`Batch #${cycle.next_number}`} className="dta-act"
      head={<header className="dta-head"><h2>Batch #{cycle.next_number}</h2>{due && <span className="is-end dta-quiet">{due}</span>}</header>}
      foot={canAct && (
        <>
          <p className="dta-foot-line">
            {n ? <><span>You add the letter in the next step</span><button type="button" className="wk-link" onClick={onClear}>Clear</button></> : 'Tick sites in the list'}
          </p>
          <span className="dta-do is-wide">
            <ShareButton villageIds={villageIds} from="ready to submit" />
            <button type="button" className="ik-main-button" disabled={!n || busy} aria-busy={busy || undefined} onClick={onDraft}>Create draft #{cycle.next_number}</button>
          </span>
        </>
      )}>
      <div className="dta-fill">
        <u className="dta-progress is-ink"><GrowBar value={pct} /></u>
        <p className="dta-quiet">{line}</p>
        <Facts facts={[
          ['Sites', <CountUp key="s" value={sites.length} />], ['Villages', <CountUp key="v" value={n} />],
          ['SSV reports', n ? 'All there' : ''], ['Owner', ownerFact],
        ]} />
      </div>
    </WorkCard>
  )
}

/** Ready: the sites whose villages can go to ICT, and the draft of the next batch (UEP-83). */
export default function ReadyView({ find }) {
  const { summary, decisions, canAct } = useSubmissions()
  const navigate = useNavigate()
  const [reason, setReason] = useState('')
  const [sinceOn, setSinceOn] = useState(false)
  const [since, setSince] = useState(() => shamsiDay(summary.cycle.last_date))
  const asked = { reason: reason || undefined, since: (sinceOn && dayOf(since)) || undefined }
  const list = useLoad(() => api.fetchReady(asked), JSON.stringify(asked), { keep: true })
  useViewReload(list.reload)
  const rows = list.data?.sites ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, find })
  const { ticked, toggleVillage, toggleSites, chosenOf, isWhole, clear } = useVillageTicks()
  const chosen = table.shown.filter((site) => chosenOf(site).length)
  const villageIds = chosen.flatMap(chosenOf)
  const { onExport, exporting } = useExport(() => ({ url: '/submissions/share/excel', body: { village_ids: table.shown.flatMap((site) => site.villages.map((v) => v.id)) }, name: 'ready-to-submit.xlsx' }))

  const columns = useMemo(() => [
    siteColumn(),
    { key: 'villages', label: 'Villages', className: 'dta-c-pick', cell: (site) => <VillagePicker site={site} ticked={ticked} readOnly={!canAct} onToggle={toggleVillage} /> },
    PROVINCE_COLUMN,
    { key: 'reason', label: 'Reason', className: 'dta-c-con', cell: (site) => <span title={reasonWords(site)}>{reasonWords(site)}</span> },
    { key: 'done', label: 'Drive-tested', className: 'dta-c-date', cell: (site) => shortDay(site.dt_date) },
  ], [ticked, canAct, toggleVillage])

  const toggle = useCallback((site) => { if (canAct && canGo(site)) toggleSites([site]) }, [canAct, toggleSites])
  const draft = async () => {
    let number
    const done = await decisions.decide({
      keys: chosen.map(keyOf),
      call: async () => {
        ({ number } = await api.createDraft(villageIds))
        return { text: `Draft #${number} made, ${plural(villageIds.length, 'village')}` }
      },
    })
    if (done) navigate(`/submissions/batches/${number}`)
  }

  const isAsked = Boolean(asked.reason || asked.since)
  const filters = {
    ...table.filters,
    selects: [{ key: 'reason', label: 'Reason', value: reason, options: [{ value: '', label: 'All reasons' }, ...REASON_OPTIONS], onChange: setReason }, ...table.filters.selects],
    changed: table.filters.changed || Boolean(reason) || sinceOn,
    onClear: () => { table.filters.onClear(); setReason(''); setSinceOn(false) },
  }
  return (
    <SubmissionsView filters={filters} load={list} onExport={onExport} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 && !isAsked ? (
        <NothingHere head={<ViewTabs />} title="Nothing to submit">{summary.cycle.due_in == null ? 'Villages appear here when their drive test is confirmed.' : `The next batch is ${cycleOf(summary.cycle).due}.`}</NothingHere>
      ) : (
        <div className="wk-work">
          <WorkCard label="Ready to submit" head={<ViewTabs><NewSince on={sinceOn} value={since} onToggle={() => setSinceOn(!sinceOn)} onChange={setSince} /></ViewTabs>}>
            <SortList label="Ready to submit" rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort} leaving={decisions.leaving}
              empty="No sites match these filters." ticks={canAct ? new Set(chosen.map(keyOf)) : undefined} canTick={canGo} isPart={(site) => !isWhole(site)}
              onTick={toggle} onTickAll={() => toggleSites(table.shown.filter(canGo))} tickName={(site) => site.site_code} onChoose={canAct ? toggle : undefined} />
          </WorkCard>
          <NextBatch sites={chosen} villageIds={villageIds} busy={decisions.busy} onDraft={draft} onClear={clear} />
        </div>
      )}
    </SubmissionsView>
  )
}
