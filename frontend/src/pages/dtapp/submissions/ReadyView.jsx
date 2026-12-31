import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import ShamsiDateField from '../../../components/work-kit/ShamsiDateField'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { tehranTodayIso } from '../../../lib/dtDate'
import { shamsiDay, isoToDay, parseShamsiInput } from '../../../lib/shamsi'
import { BASE_VALUES, PROVINCE_COLUMN, siteColumn } from '../cells'
import { NothingHere } from '../DtAppPage'
import { useExport } from '../useExport'
import { BY_PROVINCE, useListView } from '../useListView'
import { useLoad } from '../useLoad'
import { plural, shortDay } from '../words'
import * as api from './api'
import { REASONS, cycleOf } from './format'
import NoSsvView from './NoSsvView'
import SubmissionsView from './SubmissionsView'
import { useSubmissions, useViewReload } from './submissionsContext'
import { useVillageTicks } from './useVillageTicks'
import VillagePicker from './VillagePicker'
import ListHead from '../ListHead'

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

function Step({ at, now, title, children }) {
  return (
    <li className={at < now ? 'is-done' : at === now ? 'is-now' : undefined} aria-current={at === now ? 'step' : undefined}>
      <i aria-hidden="true">{at < now ? <Glyph name="tick" size={14} /> : at}</i>
      <div><b>{title}</b><span>{children}</span></div>
    </li>
  )
}

/** The next batch: the whole way of it, and the step to do now. */
function NextBatch({ sites, villageIds, busy, onCreate, onClear }) {
  const { summary, canAct, openPanel } = useSubmissions()
  const { cycle, owner, is_pm: isPM } = summary
  const n = villageIds.length
  return (
    <WorkCard label={`Batch ${cycle.next_number}`} className="dta-act is-way"
      head={<header className="dta-batch-head"><div><h2>Batch {cycle.next_number}</h2><span className="dta-quiet">{cycleOf(cycle).due}</span></div></header>}
      foot={canAct && <button type="button" className="ik-main-button" disabled={!n || busy} aria-busy={busy || undefined} onClick={onCreate}>Create batch {cycle.next_number}</button>}>
      <ol className="dta-way">
        <Step at={1} now={n ? 2 : 1} title="Choose sites">
          {n ? <>{plural(sites.length, 'site')}, {plural(n, 'village')} <button type="button" className="wk-link" onClick={onClear}>Clear</button></> : 'Tick them in the list'}
        </Step>
        <Step at={2} now={n ? 2 : 1} title="Create the batch">It opens in Batches</Step>
        <Step at={3} now={n ? 2 : 1} title="Send it to ICT">Share the files and mark it as sent</Step>
        <Step at={4} now={n ? 2 : 1} title="Add the three letters">Number, date and PDF, when each is signed</Step>
      </ol>
      <p className="dta-owner">Owner <b>{owner?.name || 'No owner'}</b>{isPM && <button type="button" className="wk-link" onClick={() => openPanel({ kind: 'owner' })}>Change</button>}</p>
    </WorkCard>
  )
}

const blockedCount = (data) => (data ? data.rows.length + data.mismatch.length : 0)

/** To send: what can go to ICT, or, when asked, what cannot and why. */
export default function ReadyView({ blocked, startsBlocked, ...rest }) {
  const [isBlocked, setIsBlocked] = useState(startsBlocked)
  const flag = { count: blockedCount(blocked.data), words: 'cannot be sent', on: isBlocked, onToggle: () => setIsBlocked(!isBlocked) }
  return isBlocked ? <NoSsvView list={blocked} find={rest.find} flag={flag} /> : <Ready {...rest} flag={flag} />
}

/** The sites whose villages can go to ICT, and the next batch (UEP-83). */
function Ready({ find, flag }) {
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
  const create = async () => {
    let number
    const done = await decisions.decide({
      keys: chosen.map(keyOf),
      call: async () => {
        ({ number } = await api.createDraft(villageIds))
        return { text: `Batch ${number} created, ${plural(villageIds.length, 'village')}` }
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
    <SubmissionsView filters={filters} load={list} flag={flag} onExport={onExport} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 && !isAsked ? (
        <NothingHere title="Nothing to submit" />
      ) : (
        <div className="wk-work">
          <WorkCard label="Ready to submit" head={<ListHead><NewSince on={sinceOn} value={since} onToggle={() => setSinceOn(!sinceOn)} onChange={setSince} /></ListHead>}>
            <SortList label="Ready to submit" rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort} leaving={decisions.leaving}
              empty="No sites match these filters." ticks={canAct ? new Set(chosen.map(keyOf)) : undefined} canTick={canGo} isPart={(site) => !isWhole(site)}
              onTick={toggle} onTickAll={() => toggleSites(table.shown.filter(canGo))} tickName={(site) => site.site_code} onChoose={canAct ? toggle : undefined} />
          </WorkCard>
          <NextBatch sites={chosen} villageIds={villageIds} busy={decisions.busy} onCreate={create} onClear={clear} />
        </div>
      )}
    </SubmissionsView>
  )
}
