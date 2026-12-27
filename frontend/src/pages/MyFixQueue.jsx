import { useCallback, useMemo, useState } from 'react'
import api from '../api/client'
import SortList from '../components/work-kit/SortList'
import WorkCard from '../components/work-kit/WorkCard'
import { BASE_VALUES, Chip, Fa, PROVINCE_COLUMN, RoundChip, siteColumn } from './dtapp/cells'
import DtAppPage, { NothingHere } from './dtapp/DtAppPage'
import ListHead from './dtapp/ListHead'
import MyFixCard from './dtapp/MyFixCard'
import { useDecisions } from './dtapp/useDecisions'
import { BY_PROVINCE, useListView } from './dtapp/useListView'
import { useLoad } from './dtapp/useLoad'
import { plural } from './dtapp/words'

const SELECTS = [BY_PROVINCE]
const NO_ROWS = []
const keyOf = (fix) => fix.id
const isLate = (fix) => fix.days_late > 0
// The most late first, then the longest open.
const urgency = (fix) => (fix.days_late || 0) * 1000 + (fix.days_open || 0)
const VALUES = { ...BASE_VALUES, problem: (fix) => fix.issue || '', due: urgency }
const FIRST_SORT = { key: 'due', dir: -1 }
const DESC = ['due']

const COLUMNS = [
  siteColumn((fix) => <RoundChip site={fix} round={fix.round_no} />),
  PROVINCE_COLUMN,
  { key: 'problem', label: 'Problem', cell: (fix) => (fix.issue ? <span title={fix.issue}><Fa>{fix.issue}</Fa></span> : <span className="dta-quiet">No detail recorded</span>) },
  { key: 'due', label: 'Due', className: 'dta-c-due', cell: (fix) => (fix.reroute_pending ? <span className="dta-quiet">With the PM</span> : <Urgency fix={fix} />) },
]

const loadFixes = async () => (await api.get('/hc/my/fixes')).data
const loadTeams = async () => (await api.get('/reference/problem-categories')).data.map((c) => c.name)

/**
 * The Fix queue: the one page a category owner works (power, on site, MS,
 * planning). The sites to fix at the left, one of them at the right with its
 * problem and two answers: fixed, or not my area.
 */
export default function MyFixQueue() {
  const list = useLoad(loadFixes, 'fixes', { memo: 'my-fixes' })
  const teams = useLoad(loadTeams, 'teams')
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate })
  const [openId, setOpenId] = useState(null)
  const decisions = useDecisions(list.reload)
  const { decide } = decisions
  const fix = table.shown.find((row) => row.id === openId) ?? table.shown[0] ?? null
  const others = useMemo(() => (teams.data ?? NO_ROWS).filter((name) => name !== fix?.category), [teams.data, fix?.category])

  const close = useCallback((target, note) => decide({
    keys: [target.id],
    call: async () => {
      const { data } = await api.post(`/hc/fixes/${target.id}/close`, { note })
      return { text: data.returned_to_basket ? `${target.site_code} fixed, back to a health check` : `${target.site_code} fixed. It still waits for ${target.also_waiting_on.join(', ')}` }
    },
  }), [decide])
  const reroute = useCallback((target, team, reason) => decide({
    call: async () => {
      await api.post(`/hc/fixes/${target.id}/reroute`, { to_category: team, reason })
      return { text: `${target.site_code}: the PM will confirm who it belongs to` }
    },
  }), [decide])

  return (
    <DtAppPage title="Fix queue" filters={rows.length ? table.filters : undefined} load={list} what="Your queue" message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="Nothing waiting on you">A site appears here when its health check fails and the PM sends it to your team.</NothingHere> : (
        <div className="wk-work">
          <WorkCard label="Sites to fix" head={<ListHead />}>
            <SortList label="Sites to fix" rows={table.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort} leaving={decisions.leaving}
              empty="No sites match these filters." chosen={fix?.id} onChoose={(row) => setOpenId(row.id)} />
          </WorkCard>
          {fix && <MyFixCard key={`${fix.id} ${fix.reroute_pending}`} fix={fix} teams={others} busy={decisions.busy} onFixed={close} onReroute={reroute} />}
        </div>
      )}
    </DtAppPage>
  )
}

/** "5 days late", "Due today", "Due in 2 days"; red only when it is late. */
export function Urgency({ fix }) {
  if (fix.days_late > 0) return <Chip tone="bad">{plural(fix.days_late, 'day')} late</Chip>
  const left = daysUntil(fix.due_at)
  if (left === null) return <span />
  return <span className="dta-quiet">{left === 0 ? 'Due today' : `Due in ${plural(left, 'day')}`}</span>
}

function daysUntil(value) {
  const due = value ? new Date(value) : null
  if (!due || Number.isNaN(due.getTime())) return null
  return Math.max(Math.ceil((due - Date.now()) / 86400000), 0)
}
