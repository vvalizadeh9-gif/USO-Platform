import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/client'
import SortList from '../components/work-kit/SortList'
import WorkCard from '../components/work-kit/WorkCard'
import { BASE_VALUES, Fa, siteColumn } from './dtapp/cells'
import DtAppPage, { NothingHere } from './dtapp/DtAppPage'
import { isLate, problemOf } from './dtapp/fixes/fixWords'
import { Urgency } from './dtapp/fixes/FixParts'
import JourneyCard from './dtapp/fixes/JourneyCard'
import Pager from './dtapp/fixes/Pager'
import PastFixes, { PAST_DESC, PAST_SORT, PAST_VALUES } from './dtapp/fixes/PastFixes'
import TeamCard from './dtapp/fixes/TeamCard'
import { usePages } from './dtapp/fixes/usePages'
import { useTeams } from './dtapp/fixes/useTeams'
import KeepViews from './dtapp/KeepViews'
import ListHead from './dtapp/ListHead'
import { useDecisions } from './dtapp/useDecisions'
import { BY_PROVINCE, useListView } from './dtapp/useListView'
import { useLoad } from './dtapp/useLoad'

const SELECTS = [BY_PROVINCE]
const NO_ROWS = []
const keyOf = (fix) => fix.id
// The most late first, then the longest open.
const urgency = (fix) => (fix.days_late || 0) * 1000 + (fix.days_open || 0)
const VALUES = { ...BASE_VALUES, problem: problemOf, due: urgency }
const FIRST_SORT = { key: 'due', dir: -1 }
const DESC = ['due']

const COLUMNS = [
  siteColumn(),
  { key: 'problem', label: 'Problem', cell: (fix) => <span title={problemOf(fix)}><Fa>{problemOf(fix)}</Fa></span> },
  { key: 'due', label: 'Due', className: 'fx-c-due', cell: (fix) => <Urgency fix={fix} /> },
]

const loadFixes = () => api.get('/hc/my/fixes').then((r) => r.data)
const loadPast = () => api.get('/hc/my/fixes/history').then((r) => r.data)
const Counted = ({ name, count }) => <>{name}{count != null && <span className="fx-count"> {count}</span>}</>

/**
 * The Fix queue: the one page a category owner works (UEP-130). To fix: the
 * sites, the open one with its answers, and its journey, in three boxes that
 * never scroll; History: what this team resolved or sent on.
 */
export default function MyFixQueue() {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'history' ? 'history' : 'fix'
  const list = useLoad(loadFixes, 'fixes', { memo: 'my-fixes' })
  const past = useLoad(loadPast, 'past', { memo: 'my-fixes-past' })
  const views = {
    value: view,
    onChange: (next) => setParams(next === 'history' ? { view: next } : {}),
    options: [
      { value: 'fix', label: <Counted name="To fix" count={list.data?.length} /> },
      { value: 'history', label: <Counted name="History" count={past.data?.length} /> },
    ],
  }
  const reload = useCallback(() => Promise.all([list.reload(), past.reload()]), [list, past])
  return (
    <KeepViews id={view}>
      {view === 'history' ? <History list={past} views={views} /> : <ToFix list={list} views={views} siteId={Number(params.get('site')) || null} onReload={reload} />}
    </KeepViews>
  )
}

function ToFix({ list, views, siteId, onReload }) {
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate })
  const teams = useTeams()
  const asked = rows.find((row) => row.work_item_id === siteId)?.id ?? null
  const [chosen, setChosen] = useState(null)
  const openId = chosen ?? asked
  const pages = usePages(table.shown, { openKey: asked, keyOf })
  const decisions = useDecisions(onReload)
  const { decide } = decisions
  const fix = pages.shown.find((row) => row.id === openId) ?? pages.shown[0] ?? null
  const others = useMemo(() => teams.filter((name) => name !== fix?.category), [teams, fix?.category])

  const resolve = useCallback((target, note) => decide({
    keys: [target.id],
    call: async () => {
      await api.post(`/hc/fixes/${target.id}/close`, { note })
      return { text: `${target.site_code} resolved. The PM or the coordinator confirms it` }
    },
  }), [decide])
  const pass = useCallback((target, team, reason) => decide({
    keys: [target.id],
    way: 'back',
    call: async () => {
      await api.post(`/hc/fixes/${target.id}/pass`, { to_category: team, reason })
      return { text: `${target.site_code} is now with ${team ?? 'the PM and the coordinator'}` }
    },
  }), [decide])

  return (
    <DtAppPage title="Fix queue" views={views} filters={rows.length ? table.filters : undefined} load={list} what="Your queue" message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="Nothing waits for you" /> : (
        <div className="wk-work fx-board fx-three">
          <WorkCard label="Sites to fix" head={<ListHead />} foot={<Pager {...pages} />}>
            <SortList label="Sites to fix" rows={pages.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort} leaving={decisions.leaving}
              empty="No sites match these filters." chosen={fix?.id} onChoose={(row) => setChosen(row.id)} />
          </WorkCard>
          {fix && <TeamCard key={`${fix.id} ${fix.opened_at}`} fix={fix} teams={others} busy={decisions.busy} onResolved={resolve} onPass={pass} />}
          {fix && <JourneyCard key={`journey ${fix.id}`} fix={fix} mine turn={fix.opened_at} />}
        </div>
      )}
    </DtAppPage>
  )
}

function History({ list, views }) {
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: PAST_VALUES, desc: PAST_DESC, sort: PAST_SORT })
  return (
    <DtAppPage title="Fix queue" views={views} filters={rows.length ? table.filters : undefined} load={list} what="Your history">
      <PastFixes of="team" rows={rows} table={table} />
    </DtAppPage>
  )
}
