import { useCallback, useEffect, useMemo, useState } from 'react'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import MonthCard from '../../../components/insights-kit/MonthCard'
import { InsightsBones, InsightsFailed } from '../../../components/insights-kit/PageStates'
import ScopeFilters from '../../../components/insights-kit/ScopeFilters'
import TotalsRow from '../../../components/insights-kit/TotalsRow'
import { monthIndex, periodKey, resolveFocus } from '../../../components/insights-kit/periods'
import { useBoardKeys } from '../../../components/insights-kit/useBoardKeys'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { usePageScope } from '../../../components/insights-kit/usePageScope'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import DetailsPanel from './DetailsPanel'
import { ReasonsCard, WaitingCard } from './PendingCards'
import TrendCard from './DtTrend'
import { useFetch } from './hooks'
import {
  OTHERS, allYearsMonth, doneInMonth, monthModel, problematic, reasonsOf, scopeParams, stepsOf, totalSelection, totalsOf, waitingOf,
} from './model'

const UNITS = ['sites', 'villages']
const SITE_LIST = { name: 'the site list', to: (term) => `/drive-test/sites?q=${encodeURIComponent(term)}` }

/** The Drive test dashboard (UEP-45, redesigned in UEP-74): one screen, every
 * figure from `GET /drive-test/dashboard`, details from `/drive-test/dashboard/drill`. */
export default function DtDashboard() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const page = usePageScope(UNITS[0])
  const { unit, scope } = page
  const { data, error, reload } = useFetch('/drive-test/dashboard', scopeParams(scope))
  const [drill, setDrill] = useState(null)
  const { busy, save } = useFileExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const close = useCallback(() => setDrill(null), [])
  const exportAll = () => save('/drive-test/export', scopeParams({ provinceId: scope.provinceId }), 'dt-delivery.xlsx')
  const exportSites = (params) => save('/drive-test/dashboard/drill/export', params, 'dt-sites.xlsx')

  return (
    <InsightsPage
      title="Drive test"
      into={SITE_LIST}
      note={data?.status_today_only ? 'Pending as of today' : undefined}
      filters={<ScopeFilters units={UNITS} data={data} isContractor={isContractor} {...page} />}
      onExport={mayExport ? exportAll : undefined}
      exporting={busy}
    >
      {error && <InsightsFailed onRetry={reload} />}
      {!error && !data && <InsightsBones />}
      {!error && data && <Board data={data} page={page} isContractor={isContractor} onOpen={setDrill} paused={drill != null} />}
      {drill && (
        <DetailsPanel drill={drill} setDrill={setDrill} scope={scope} summary={data} unit={unit} onClose={close}
          onExport={mayExport ? exportSites : undefined} exporting={busy} />
      )}
    </InsightsPage>
  )
}

/** The totals, then the year, then this month and what is pending. What is on
 * the page follows `data`, so it stays whole while a new filter loads. */
function Board({ data, page, isContractor, onOpen, paused }) {
  const { unit, month, setMonth, setYear } = page
  const [view, setView] = useState('month')
  const [picked, setPicked] = useState(null)
  // One month as steps: opened by a press on that month.
  const [monthOpen, setMonthOpen] = useState(false)
  const { periods } = data
  const allYears = data.year == null
  const focus = resolveFocus(monthIndex(month, periods), periods)
  const model = useMemo(() => monthModel(data, unit), [data, unit])
  const totals = useMemo(() => totalsOf(data), [data])

  const step = useCallback((by) => {
    setMonth(periodKey(periods[Math.max(0, Math.min(periods.length - 1, focus + by))]))
  }, [periods, focus, setMonth])
  const clearPick = useCallback(() => setPicked(null), [])
  useBoardKeys({ paused, allYears, step, hasPick: picked != null, clearPick })

  const lines = reasonsOf(data, unit)
  // A filter can take the chosen reason off the page.
  const reason = lines.some((line) => line.key === picked) ? picked : null
  useEffect(() => { if (picked && !reason) setPicked(null) }, [picked, reason])

  const shown = allYears ? allYearsMonth(data, unit) : model.months[focus]
  const past = data.status_today_only
  const openTested = () => onOpen({ root: 'dtdone', filters: [doneInMonth(shown)] })
  const steps = shown.future ? [] : stepsOf(shown, model).map((one) => (
    one.key === 'tested' && !allYears && shown.done > 0 ? { ...one, title: `Show these ${unit}`, onOpen: openTested } : one
  ))
  const pickReason = (key) => (key === OTHERS ? onOpen(problematic()) : setPicked(key === reason ? null : key))
  const openWaiting = () => onOpen(reason ? problematic(reason) : { root: 'pending', filters: [], today: true })

  const pickMonth = (i) => {
    setMonthOpen(!(monthOpen && i === focus))
    setMonth(periodKey(periods[i]))
  }

  return (
    <>
      <TotalsRow thin {...totals} onOpen={(key) => onOpen(totalSelection(key))} />
      <div className="ik-board" data-testid="dt-dashboard">
        <TrendCard model={model} allYears={allYears} canSeeGap={!isContractor} view={view} onView={setView} focus={allYears || !monthOpen ? -1 : focus}
          onPick={(i) => (allYears ? setYear(String(periods[i].year)) : pickMonth(i))} />
        {monthOpen && <MonthCard month={shown} steps={steps} planned="drive tests" onClose={() => setMonthOpen(false)} canPrev={focus > 0} canNext={focus < periods.length - 1} onStep={step}
          sub={`${unit === 'villages' ? 'Villages' : 'Sites'} ${model.basket && !allYears ? 'in the basket' : 'pending'}`} />}
        <WaitingCard waiting={waitingOf(data, unit, reason)} reason={reason} unit={unit} past={past} onClear={clearPick} onOpen={openWaiting} />
        <ReasonsCard lines={lines} picked={reason} unit={unit} past={past} onPick={pickReason} onOpen={() => onOpen(problematic())} />
      </div>
    </>
  )
}
