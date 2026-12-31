import { useCallback, useMemo, useState } from 'react'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsBones, InsightsFailed } from '../../../components/insights-kit/PageStates'
import { monthIndex, periodKey, resolveFocus } from '../../../components/insights-kit/periods'
import { useBoardKeys } from '../../../components/insights-kit/useBoardKeys'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { usePageScope } from '../../../components/insights-kit/usePageScope'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import DetailsPanel from './DetailsPanel'
import DtFilters from './DtFilters'
import ChartCard from './ChartCard'
import MonthStrip from './MonthStrip'
import Tiles from './Tiles'
import WaitingCard from './WaitingCard'
import { dataFrom, tilesOf } from './board'
import { useFetch } from './hooks'
import { allYearsMonth, doneInMonth, monthModel, onAirInMonth, scopeParams, totalSelection } from './model'
import '../../../styles/explorer-pages.css'
import '../../../styles/dt-board.css'

const UNITS = ['sites', 'villages']
const SITE_LIST = { name: 'the site list', to: (term) => `/drive-test/sites?q=${encodeURIComponent(term)}` }

/** The Drive test dashboard (UEP-45, redesigned in UEP-122): one screen, every
 * figure from `GET /drive-test/dashboard`, details from `/drive-test/dashboard/drill`. */
export default function DtDashboard() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const page = usePageScope(UNITS[0])
  const { unit, scope } = page
  const { data, error, reload } = useFetch('/drive-test/dashboard', scopeParams(scope))
  const [drill, setDrill] = useState(null)
  const from = data && dataFrom(data)
  const { busy, save } = useFileExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const close = useCallback(() => setDrill(null), [])
  const exportAll = () => save('/drive-test/export', scopeParams({ provinceId: scope.provinceId }), 'dt-delivery.xlsx')
  const exportSites = (params) => save('/drive-test/dashboard/drill/export', params, 'dt-sites.xlsx')

  return (
    <InsightsPage
      title="Drive test"
      className="db-page xp-filters-page"
      into={SITE_LIST}
      switcher={from && <p className="db-from">Data of {from}</p>}
      note={data?.status_today_only ? 'Pending as of today' : undefined}
      filters={<DtFilters units={UNITS} data={data} isContractor={isContractor} {...page} />}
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

/** The totals, one chart, the month chosen in it and what waits, all on the same
 * 1/3 and 2/3. What is on the page follows `data`, so it stays whole while a new
 * filter loads. */
function Board({ data, page, isContractor, onOpen, paused }) {
  const { unit, month, setMonth, setYear } = page
  const { periods } = data
  const allYears = data.year == null
  const focus = resolveFocus(monthIndex(month, periods), periods)
  const model = useMemo(() => monthModel(data, unit), [data, unit])
  const tiles = useMemo(() => tilesOf(data), [data])

  const step = useCallback((by) => {
    setMonth(periodKey(periods[Math.max(0, Math.min(periods.length - 1, focus + by))]))
  }, [periods, focus, setMonth])
  useBoardKeys({ paused, allYears, step })

  const shown = allYears ? allYearsMonth(data, unit) : model.months[focus]
  const pick = (i) => (allYears ? setYear(String(periods[i].year)) : setMonth(periodKey(periods[i])))
  const opens = {
    // A contractor's new sites are counted by its basket, which the panel has no filter for.
    ...(!allYears && !model.basket && { came: () => onOpen({ root: 'onair', filters: [onAirInMonth(shown)] }) }),
    ...(!allYears && { tested: () => onOpen({ root: 'dtdone', filters: [doneInMonth(shown)] }) }),
    ...((shown.open || allYears) && { close: () => onOpen(totalSelection('pending')) }),
  }
  return (
    <div className="db-board" data-testid="dt-dashboard">
      <Tiles {...tiles} onOpen={(key) => onOpen(totalSelection(key))} />
      {/* What is on air is not a contractor's own number, so it has no gap. */}
      <ChartCard model={model} year={data.year} hasGap={!isContractor} focus={allYears ? -1 : focus} onPick={pick} />
      <MonthStrip month={shown} model={model} today={data.today} unit={unit} opens={opens} />
      <WaitingCard data={data} unit={unit} onOpen={onOpen} />
    </div>
  )
}
