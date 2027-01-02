import { useCallback, useMemo, useState } from 'react'
import api from '../../../api/client'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { useAuth } from '../../../context/AuthContext'
import { BASE_VALUES, siteColumn } from '../cells'
import DtAppPage, { NothingHere } from '../DtAppPage'
import ListHead from '../ListHead'
import { useDecisions } from '../useDecisions'
import { listExport, useExport } from '../useExport'
import { BY_PROVINCE, useListView } from '../useListView'
import { useLoad } from '../useLoad'
import { plural } from '../words'
import ControlCard from './ControlCard'
import { MANY_MOVES, holderOf, isLate, movesProblems } from './fixWords'
import { Moves, WithThem } from './FixParts'
import JourneyCard from './JourneyCard'
import Pager from './Pager'
import PastFixes, { PAST_DESC, PAST_SORT, PAST_VALUES } from './PastFixes'
import { usePages } from './usePages'
import { useTeams } from './useTeams'

const NO_ROWS = []
const keyOf = (fix) => fix.id
const VALUES = {
  ...BASE_VALUES, holder: holderOf, with: (fix) => fix.days_open ?? 0, total: (fix) => fix.total_days ?? 0, moves: (fix) => fix.moves ?? 0,
  why: (fix) => (fix.to_confirm ? 0 : 1),
}
const FIRST_SORT = { key: 'total', dir: -1 }
const DESC = ['with', 'total', 'moves']
const BY_TEAM = { key: 'team', label: 'Team', all: 'All teams', of: holderOf }
const SELECTS = { yours: [BY_PROVINCE], teams: [BY_TEAM, BY_PROVINCE], moved: [BY_TEAM, BY_PROVINCE] }

const HOLDER = {
  yours: { key: 'why', label: 'Waits for', cell: (fix) => (fix.to_confirm ? `Confirm: ${fix.category}` : 'Choose a team') },
  teams: { key: 'holder', label: 'Now with', cell: holderOf },
}
const columnsOf = (view) => [
  siteColumn(), HOLDER[view] ?? HOLDER.teams,
  { key: 'with', label: view === 'yours' ? 'With you' : 'With them', cell: (fix) => <WithThem fix={fix} /> },
  { key: 'total', label: 'In total', cell: (fix) => plural(fix.total_days, 'day') },
  { key: 'moves', label: 'Moves', className: 'fx-c-days', cell: (fix) => <Moves count={fix.moves} many={MANY_MOVES} /> },
]

/** Which open problems a view lists. */
export const IN_VIEW = {
  yours: (fix) => fix.with_pm,
  teams: (fix) => !fix.with_pm,
  moved: (fix) => fix.moves >= MANY_MOVES,
}
const EMPTY = { yours: 'Nothing waits for you', teams: 'No sites with the fix teams', moved: `No site moved ${MANY_MOVES} times` }

/** The sites with a problem, in Health check review: who has each one and for
 * how long, its journey, and the PM's hand on it (UEP-130).
 * @param {{ view: 'yours' | 'teams' | 'moved', views: object, list: object, find?: string, late?: boolean }} props */
export default function ProblemsPage({ view, views, list, find, late }) {
  const readOnly = !movesProblems(useAuth().user)
  const all = list.data ?? NO_ROWS
  const rows = useMemo(() => all.filter(IN_VIEW[view]), [all, view])
  const table = useListView(rows, { selects: SELECTS[view], values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const teams = useTeams()
  const decisions = useDecisions(list.reload)
  const { decide } = decisions
  const [openId, setOpenId] = useState(null)
  const pages = usePages(table.shown)
  const fix = pages.shown.find((row) => row.id === openId) ?? pages.shown[0] ?? null
  const columns = useMemo(() => columnsOf(view), [view])
  const { onExport, exporting } = useExport(() => listExport('problematic', table.shown))

  const close = useCallback((target, note) => decide({
    keys: [target.id],
    call: async () => {
      const { data } = await api.post(`/hc/fixes/${target.id}/close`, { note })
      const done = target.to_confirm ? 'confirmed as fixed' : 'resolved'
      return { text: data.returned_to_basket ? `${target.site_code} ${done}, back to the health check assignment` : `${target.site_code} ${done}. It still waits for ${target.also_waiting_on.join(', ')}` }
    },
  }), [decide])
  const send = useCallback((target, team, comment) => decide({
    keys: view === 'yours' ? [target.id] : [],
    way: 'back',
    call: async () => {
      await api.post(`/hc/fixes/${target.id}/send`, { to_category: team, comment })
      return { text: `${target.site_code} is now with ${team}` }
    },
  }), [decide, view])

  return (
    <DtAppPage title="Health check review" views={views} filters={table.filters} load={list} message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }} onExport={onExport} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 ? <NothingHere title={EMPTY[view]} /> : (
        <div className="wk-work fx-board fx-three">
          <WorkCard label="Problem sites" head={<ListHead />} foot={<Pager {...pages} />}>
            <SortList label="Problem sites" rows={pages.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort} leaving={decisions.leaving}
              empty="No sites match these filters." chosen={fix?.id} onChoose={(row) => setOpenId(row.id)} />
          </WorkCard>
          {fix && <ControlCard key={`${fix.id} ${fix.opened_at}`} fix={fix} teams={teams} busy={decisions.busy} readOnly={readOnly} onClose={close} onSend={send} />}
          {fix && <JourneyCard key={`journey ${fix.id}`} fix={fix} mine={fix.with_pm && !readOnly} turn={fix.opened_at} />}
        </div>
      )}
    </DtAppPage>
  )
}

const loadPast = () => api.get('/hc/queues/remediations/history').then((r) => r.data)

/** Every problem that was resolved. */
export function ResolvedPage({ views, find }) {
  const list = useLoad(loadPast, 'past', { memo: 'dt:problems-past' })
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: PAST_SELECTS, values: PAST_VALUES, desc: PAST_DESC, sort: PAST_SORT, find })
  return (
    <DtAppPage title="Health check review" views={views} filters={table.filters} load={list}>
      <PastFixes of="pm" rows={rows} table={table} />
    </DtAppPage>
  )
}
const PAST_SELECTS = [BY_PROVINCE]
