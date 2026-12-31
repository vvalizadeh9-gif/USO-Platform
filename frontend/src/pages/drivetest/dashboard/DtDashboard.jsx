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
import MonthStatus from './MonthStatus'
import ReasonsCard from './ReasonsCard'
import Tiles from './Tiles'
import { GapCard, ProgressCard } from './TrendCards'
import { reasonTable, tilesOf } from './board'
import { useFetch } from './hooks'
import { OTHERS, allYearsMonth, doneInMonth, monthModel, problematic, scopeParams, totalSelection } from './model'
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

/** The totals, the status of one month, the gap and the progress, and why sites
 * are problematic, all on the same 1/3 and 2/3. What is on the page follows
 * `data`, so it stays whole while a new filter loads. */
function Board({ data, page, isContractor, onOpen, paused }) {
  const { unit, month, setMonth, setYear } = page
  const { periods } = data
  const allYears = data.year == null
  const past = data.status_today_only
  const focus = resolveFocus(monthIndex(month, periods), periods)
  const model = useMemo(() => monthModel(data, unit), [data, unit])
  const tiles = useMemo(() => tilesOf(data), [data])
  const table = useMemo(() => reasonTable(data, unit), [data, unit])

  const step = useCallback((by) => {
    setMonth(periodKey(periods[Math.max(0, Math.min(periods.length - 1, focus + by))]))
  }, [periods, focus, setMonth])
  useBoardKeys({ paused, allYears, step })

  const shown = allYears ? allYearsMonth(data, unit) : model.months[focus]
  const pick = (i) => (allYears ? setYear(String(periods[i].year)) : setMonth(periodKey(periods[i])))
  const chart = { model, focus: allYears ? -1 : focus, onPick: pick }
  return (
    <div className={`db-board${isContractor ? ' is-own' : ''}`} data-testid="dt-dashboard">
      <Tiles {...tiles} onOpen={(key) => onOpen(totalSelection(key))} />
      <MonthStatus month={shown} model={model} unit={unit} canPrev={focus > 0} canNext={focus < periods.length - 1} onStep={step}
        onTested={allYears ? undefined : () => onOpen({ root: 'dtdone', filters: [doneInMonth(shown)] })}
        onPending={shown.open || allYears ? () => onOpen(totalSelection('pending')) : undefined} />
      {/* What is on air is not a contractor's own number, so it has no gap. */}
      {!isContractor && <GapCard {...chart} year={data.year} />}
      <ProgressCard {...chart} allYears={allYears} />
      <ReasonsCard table={table} unit={unit} past={past} onOpen={(key) => onOpen(problematic(key === OTHERS ? undefined : key))} />
    </div>
  )
}
