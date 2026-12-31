import { useCallback, useEffect, useMemo, useState } from 'react'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsBones, InsightsFailed } from '../../components/insights-kit/PageStates'
import ScopeFilters from '../../components/insights-kit/ScopeFilters'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { monthIndex, periodKey, resolveFocus } from '../../components/insights-kit/periods'
import { useBoardKeys } from '../../components/insights-kit/useBoardKeys'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { useFetch } from '../drivetest/dashboard/hooks'
import DetailsPanel from './accDashboard/DetailsPanel'
import { CausesCard, WaitingCard } from './accDashboard/LeftCards'
import MonthCard from './accDashboard/MonthCard'
import Totals from './accDashboard/Totals'
import TrendCard from './accDashboard/TrendCard'
import {
  STREAMS, allYearsMonth, causesOf, drillParams, hasDatedApprovals, monthModel, planKind,
  scopeParams, streamOf, waitingOf,
} from './accDashboard/model'
import { useAcceptanceScope } from './accDashboard/useAcceptanceScope'
import { useVillageExport } from './accDashboard/useVillageExport'

const VIEWS = STREAMS.map(({ key, label }) => ({ value: key, label }))
const UNITS = ['villages', 'sites']
const EVERY_VILLAGE = { root: 'dtdone', base: [], path: [] }

/**
 * The Acceptance dashboard (UEP-46, redesigned in UEP-75): how many
 * drive-tested villages ICT and CRA have accepted, month by month against the
 * plan, and where the rest waits. Figures from `GET /acceptance/dashboard`,
 * plans from `/acceptance/progress`, one selection for the details, the
 * village list and the Excel file from `/acceptance/dashboard/{drill,villages,export}`.
 */
export default function AcceptanceDashboard() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const page = useAcceptanceScope()
  const { stream, unit, scope } = page
  const dashboard = useFetch('/acceptance/dashboard', scopeParams(scope))
  const [drill, setDrill] = useState(null)
  const { busy, save } = useVillageExport()
  const mayExport = can(user, FEATURE.EXPORTS)

  const open = useCallback((what) => setDrill({ path: [], stream, ...what }), [stream])
  const close = useCallback(() => setDrill(null), [])
  const exportAll = () => save(drillParams({ ...EVERY_VILLAGE, stream }, scope))
  const { data, error, reload } = dashboard

  return (
    <InsightsPage
      title="Acceptance"
      switcher={<WordSwitch label="Accepted by" options={VIEWS} value={stream} onChange={page.setStream} />}
      className="is-full"
      filters={<ScopeFilters units={UNITS} data={data} isContractor={isContractor} {...page} />}
      onExport={mayExport ? exportAll : undefined}
      exporting={busy}
    >
      {error && <InsightsFailed error={error} onRetry={reload} />}
      {!error && !data && <InsightsBones />}
      {!error && data && <Board data={data} page={page} isContractor={isContractor} onOpen={open} paused={drill != null} />}
      {drill && (
        <DetailsPanel drill={drill} setDrill={setDrill} scope={scope} unit={unit} onClose={close}
          onExport={mayExport ? save : undefined} exporting={busy} />
      )}
    </InsightsPage>
  )
}

/** The totals, then the year, then this month and what is left. */
function Board({ data, page, isContractor, onOpen, paused }) {
  const { stream, unit, scope, month, setMonth, setYear } = page
  const allYears = scope.year === 'all'
  const oneContractor = isContractor || scope.contractorId != null
  const [view, setView] = useState('month')
  const [picked, setPicked] = useState(null)
  // One month as steps: opened by a press on that month.
  const [monthOpen, setMonthOpen] = useState(false)
  const progress = useFetch('/acceptance/progress', { ...scopeParams(scope), year: scope.year ?? data.today.year }, !allYears)
  const plans = progress.fresh ? progress.data : null

  const { periods } = data
  const focus = resolveFocus(monthIndex(month, periods), periods)
  const model = useMemo(() => monthModel({
    periods, progress: plans, stream, unit, basket: oneContractor,
    plan: planKind({ data, progress: plans, stream, unit, allYears, oneContractor }),
  }), [periods, plans, data, stream, unit, allYears, oneContractor])
  const step = useCallback((by) => {
    const next = periods[Math.max(0, Math.min(periods.length - 1, focus + by))]
    setMonth(periodKey(next))
  }, [periods, focus, setMonth])

  useEffect(() => setPicked(null), [stream])
  const clearPick = useCallback(() => setPicked(null), [])
  useBoardKeys({ paused, allYears, step, hasPick: picked != null, clearPick })

  const causes = causesOf(data, stream, unit)
  const line = causes.lines.find((l) => l.key === picked) ?? null
  const shown = allYears ? allYearsMonth(data, stream, unit) : model.months[focus]
  const past = data.status_today_only
  const openLeft = () => onOpen(line ? { ...line.open, name: line.openName ?? line.name } : { root: 'remaining', base: [], today: true, name: 'Remaining' })

  const pickMonth = (i) => {
    setMonthOpen(!(monthOpen && i === focus))
    setMonth(periodKey(periods[i]))
  }

  return (
    <>
      <Totals data={data} stream={stream} unit={unit} onOpen={onOpen} />
      <div className="ik-board" data-testid="acc-dashboard">
        <TrendCard model={model} stream={stream} allYears={allYears} canSeeGap={!isContractor} view={view} onView={setView}
          focus={allYears || !monthOpen ? -1 : focus} onPick={(i) => (allYears ? setYear(String(periods[i].year)) : pickMonth(i))}
          undated={!allYears && !hasDatedApprovals(periods, stream)} />
        {monthOpen && <MonthCard month={shown} stream={stream} unit={unit} basket={oneContractor} onClose={() => setMonthOpen(false)} canPrev={focus > 0} canNext={focus < periods.length - 1}
          onStep={step} onOpenAccepted={() => onOpen({ root: 'approved', base: [], period: periodKey(shown), name: `${streamOf(stream).done}, ${shown.label}` })} />}
        <WaitingCard waiting={waitingOf(data, stream, unit, line)} line={line} stream={stream} unit={unit} past={past} onClear={clearPick} onOpen={openLeft} />
        <CausesCard causes={causes} picked={picked} unit={unit} past={past}
          onPick={(key) => setPicked(key === picked ? null : key)} onOpen={() => onOpen({ ...causes.open, name: causes.openName })} />
      </div>
    </>
  )
}
