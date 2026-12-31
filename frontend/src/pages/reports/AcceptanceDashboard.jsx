import { useCallback, useMemo, useState } from 'react'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsBones, InsightsFailed } from '../../components/insights-kit/PageStates'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { monthIndex, periodKey, resolveFocus } from '../../components/insights-kit/periods'
import { useBoardKeys } from '../../components/insights-kit/useBoardKeys'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import MonthStrip from '../drivetest/dashboard/MonthStrip'
import Tiles from '../drivetest/dashboard/Tiles'
import { dataFrom } from '../drivetest/dashboard/board'
import { useFetch } from '../drivetest/dashboard/hooks'
import AccFilters from './accDashboard/AccFilters'
import ChartCard from './accDashboard/ChartCard'
import DetailsPanel from './accDashboard/DetailsPanel'
import LeftCard from './accDashboard/LeftCard'
import { statusOf, tilesOf, wordsOf } from './accDashboard/board'
import {
  STREAMS, allYearsMonth, drillParams, hasDatedApprovals, monthModel, planKind, scopeParams, streamOf, totalSelection,
} from './accDashboard/model'
import { useAcceptanceScope } from './accDashboard/useAcceptanceScope'
import { useVillageExport } from './accDashboard/useVillageExport'
import '../../styles/explorer-pages.css'
import '../../styles/dt-board.css'
import '../../styles/acc-board.css'

const VIEWS = STREAMS.map(({ key, label }) => ({ value: key, label }))
const UNIT = 'villages'
const EVERY_VILLAGE = { root: 'dtdone', base: [], path: [] }

/**
 * The Acceptance dashboard (UEP-46, redesigned in UEP-123): how many
 * drive-tested villages ICT and CRA have accepted, month by month against the
 * plan, and what they still have to approve. It counts villages; the sites are
 * in the details. Figures from `GET /acceptance/dashboard`, plans from
 * `/acceptance/progress`, one selection for the details, the village list and
 * the Excel file from `/acceptance/dashboard/{drill,villages,export}`.
 */
export default function AcceptanceDashboard() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const page = useAcceptanceScope()
  const { stream, scope } = page
  const { data, error, reload } = useFetch('/acceptance/dashboard', scopeParams(scope))
  const [drill, setDrill] = useState(null)
  const { busy, save } = useVillageExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const from = data && dataFrom(data)

  const open = useCallback((what) => setDrill({ path: [], stream, ...what }), [stream])
  const close = useCallback(() => setDrill(null), [])
  const exportAll = () => save(drillParams({ ...EVERY_VILLAGE, stream }, scope))

  return (
    <InsightsPage
      title="Acceptance"
      className="db-page ac-page xp-filters-page"
      switcher={(
        <>
          <WordSwitch label="Accepted by" options={VIEWS} value={stream} onChange={page.setStream} />
          {from && <p className="db-from">Data of {from}</p>}
        </>
      )}
      note={data?.status_today_only ? 'Remaining as of today' : undefined}
      filters={<AccFilters data={data} isContractor={isContractor} {...page} />}
      onExport={mayExport ? exportAll : undefined}
      exporting={busy}
    >
      {error && <InsightsFailed error={error} onRetry={reload} />}
      {!error && !data && <InsightsBones />}
      {!error && data && <Board data={data} page={page} isContractor={isContractor} onOpen={open} paused={drill != null} />}
      {drill && (
        <DetailsPanel drill={drill} setDrill={setDrill} scope={scope} unit={UNIT} onClose={close}
          onExport={mayExport ? save : undefined} exporting={busy} />
      )}
    </InsightsPage>
  )
}

/** The totals, one chart, the month chosen in it and what is left, all on the
 * same 1/3 and 2/3. */
function Board({ data, page, isContractor, onOpen, paused }) {
  const { stream, scope, month, setMonth, setYear } = page
  const allYears = scope.year === 'all'
  const oneContractor = isContractor || scope.contractorId != null
  const progress = useFetch('/acceptance/progress', { ...scopeParams(scope), year: scope.year ?? data.today.year }, !allYears)
  const plans = progress.fresh ? progress.data : null

  const { periods } = data
  const focus = resolveFocus(monthIndex(month, periods), periods)
  const model = useMemo(() => monthModel({
    periods, progress: plans, stream, unit: UNIT, basket: false, planOnly: true,
    plan: planKind({ data, progress: plans, stream, unit: UNIT, allYears, oneContractor }),
  }), [periods, plans, data, stream, allYears, oneContractor])
  const tiles = useMemo(() => tilesOf(data, stream), [data, stream])
  const step = useCallback((by) => {
    setMonth(periodKey(periods[Math.max(0, Math.min(periods.length - 1, focus + by))]))
  }, [periods, focus, setMonth])
  useBoardKeys({ paused, allYears, step })

  const shown = allYears ? allYearsMonth(data, stream, UNIT) : model.months[focus]
  const pick = (i) => (allYears ? setYear(String(periods[i].year)) : setMonth(periodKey(periods[i])))
  const place = scope.provinceId != null ? 'province' : scope.craRegion != null ? 'CRA region' : ''
  const inMonth = (root, name) => () => onOpen({ root, base: [], period: periodKey(shown), name: `${name}, ${shown.label}` })
  const opens = {
    ...(!allYears && { tested: inMonth('dtdone', 'Drive-tested'), accepted: inMonth('approved', streamOf(stream).done) }),
    ...((shown.open || allYears) && { close: () => onOpen({ root: 'remaining', base: [], today: true, name: 'Remaining' }) }),
  }
  return (
    <div className="db-board" data-testid="acc-dashboard">
      <Tiles {...tiles} onOpen={(key) => onOpen(totalSelection(data, stream, key))} />
      <ChartCard model={model} stream={stream} allYears={allYears} focus={allYears ? -1 : focus} onPick={pick}
        undated={!allYears && !hasDatedApprovals(periods, stream)} />
      <MonthStrip month={shown} unit={UNIT} opens={opens} words={wordsOf(shown, data.today, stream, place)}
        steps={shown.future ? [] : statusOf(shown, stream)} later="Open, DT, Accepted and Close come when the month starts." />
      <LeftCard data={data} stream={stream} onOpen={onOpen} />
    </div>
  )
}
