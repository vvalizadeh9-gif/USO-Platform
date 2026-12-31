import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { BASE_VALUES, PROVINCE_COLUMN, RoundChip, WaitCell, siteColumn, waitScale } from './cells'
import ArchivePage from './ArchivePage'
import KeepViews from './KeepViews'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import FixCard from './FixCard'
import { useDecisions } from './useDecisions'
import { listExport, useExport } from './useExport'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { useReadOnly } from './useReadOnly'
import { teamLabel } from './words'

const OPTIONS = [{ value: 'all', label: 'All' }, { value: 'moves', label: 'Asked to move' }, { value: 'history', label: 'History' }]
const TITLE = 'Problematic sites'
const teamOf = (fix) => teamLabel(fix.owner_role) || 'Nobody'
const SELECTS = [{ key: 'team', label: 'Owning team', all: 'All teams', of: teamOf }, BY_PROVINCE]
const VALUES = { ...BASE_VALUES, team: teamOf, problem: (fix) => fix.category || '', open: (fix) => fix.days_open ?? 0 }
const FIRST_SORT = { key: 'open', dir: -1 }
const DESC = ['open']
const NO_ROWS = []
const keyOf = (fix) => fix.id
const isLate = (fix) => fix.days_late > 0
const allowedOf = (fix) => (fix.due_at && fix.opened_at ? Math.max(1, Math.round((new Date(fix.due_at) - new Date(fix.opened_at)) / 86400000)) : null)

/** The open fixes, each with its team's request to move it. */
const loadFixes = async () => {
  const [fixes, moves] = await Promise.all([api.get('/hc/queues/remediations'), api.get('/hc/queues/reroutes')])
  const moveOf = new Map(moves.data.map((move) => [move.id, move]))
  return fixes.data.map((fix) => ({ ...fix, move: moveOf.get(fix.id) ?? null }))
}

/** Problematic sites: the open ones, and the past. */
export default function ProblematicSites({ view, onView, find, late }) {
  const { user } = useAuth()
  const options = can(user, FEATURE.HC_RESULTS) || can(user, FEATURE.DT_HISTORY) ? OPTIONS : OPTIONS.slice(0, 2)
  const views = { value: view, onChange: onView, options }
  return (
    <KeepViews id={view === 'history' ? 'history' : 'now'}>
      {view === 'history' ? <ArchivePage of="problems" title={TITLE} views={views} find={find} /> : <ProblematicPage view={view} views={views} find={find} late={late} />}
    </KeepViews>
  )
}

/** Problematic basket: every open fix and who owns it; the site's history and
 * what can be done at the right (UEP-83).
 * @param {{ view: 'all' | 'moves', views: object, find?: string, late?: boolean }} props */
function ProblematicPage({ view, views, find, late }) {
  const readOnly = useReadOnly(FEATURE.HC_PROBLEMATIC)
  const list = useLoad(loadFixes, 'fixes', { memo: 'dt:problematic' })
  const all = list.data ?? NO_ROWS
  const rows = useMemo(() => (view === 'moves' ? all.filter((fix) => fix.move) : all), [all, view])
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const [openId, setOpenId] = useState(null)
  const decisions = useDecisions(list.reload)
  const { decide } = decisions
  const { onExport, exporting } = useExport(() => listExport('problematic', table.shown))
  const fix = table.shown.find((row) => row.id === openId) ?? table.shown[0] ?? null
  const others = fix ? all.filter((row) => row.work_item_id === fix.work_item_id && row.id !== fix.id).length : 0

  const columns = useMemo(() => {
    const scale = waitScale(rows, (row) => row.days_open, allowedOf)
    return [
      siteColumn((row) => <RoundChip site={row} round={row.round_no} />), PROVINCE_COLUMN,
      { key: 'team', label: 'Owning team', className: 'dta-c-team', cell: teamOf },
      { key: 'problem', label: 'Problem', cell: (row) => <span title={row.category}>{row.category}</span> },
      { key: 'open', label: <>Open <small>days</small></>, className: 'dta-c-open', cell: (row) => <WaitCell days={row.days_open} allowed={allowedOf(row)} scale={scale} /> },
    ]
  }, [rows])

  const close = useCallback((target, note) => decide({
    keys: [target.id],
    call: async () => {
      await api.post(`/hc/fixes/${target.id}/close`, { note })
      return { text: others ? `${target.site_code} fixed for ${teamOf(target)}` : `${target.site_code} fixed, back to a health check` }
    },
  }), [decide, others])
  const answerMove = useCallback((target, approve) => decide({
    keys: approve || view === 'moves' ? [target.id] : [],
    call: async () => {
      await api.post(`/hc/fixes/${target.id}/reroute/decide`, { approve })
      return { text: approve ? `${target.site_code} moved to ${target.move.to_category}` : `${target.site_code} stays with ${teamOf(target)}` }
    },
  }), [decide, view])

  return (
    <DtAppPage title={TITLE} views={views} filters={table.filters} load={list} message={decisions.message}
      flag={{ count: table.lateCount, on: table.late, onToggle: table.toggleLate }} onExport={onExport} exporting={exporting} exportOff={!table.shown.length}>
      {rows.length === 0 ? (
        view === 'moves' ? <NothingHere title="No requests" /> : <NothingHere title="No problematic sites" />
      ) : (
        <div className="wk-work">
          <WorkCard label="Open fixes" head={<ListHead />}>
            <SortList label="Open fixes" rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort} leaving={decisions.leaving}
              empty="No sites match these filters." chosen={fix?.id} onChoose={(row) => setOpenId(row.id)} />
          </WorkCard>
          {fix && <FixCard key={fix.id} fix={fix} team={teamOf(fix)} allowed={allowedOf(fix)} others={others} busy={decisions.busy} readOnly={readOnly} onFixed={close} onAnswer={answerMove} />}
        </div>
      )}
    </DtAppPage>
  )
}
