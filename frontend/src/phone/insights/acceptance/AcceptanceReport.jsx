import { useMemo } from 'react'
import { amount } from '../../../components/insights-kit/format'
import { monthIndex, periodKey, resolveFocus } from '../../../components/insights-kit/periods'
import { useAuth } from '../../../context/AuthContext'
import {
  STREAMS, allYearsMonth, causesOf, deeper, drillParams, hasDatedApprovals, monthFacts, monthModel, planKind, scopeParams, sectionsOf, stepsOf, streamOf,
  totalCards, totalSelection, villageLine, waitingOf,
} from '../../../pages/reports/accDashboard/model'
import { Words } from '../../kit/Controls'
import Details, { VillagesList } from '../../lists/Details'
import { changed, useLayers } from '../../shell/history'
import { Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import { CausesPage, MonthPage, MonthsPage, TotalsPage, WaitingPage } from '../shared/FlowPages'
import Report from '../shared/Report'
import { scopeFields, useScope, withScope } from '../shared/useScope'

const UNITS = ['villages', 'sites'], PATH = '/reports/acceptance'
const VIEWS = STREAMS.map(({ key, label }) => ({ value: key, label }))
const NO_DATES = 'No approvals are dated this year yet. Dates come from the CPM letter dates (ICT BG, CRA BO) or from approvals made in UEP.'
const fileOf = (params) => ({ name: 'acceptance-villages.xlsx', path: '/acceptance/dashboard/export', params })

/** The villages behind one number: `drill` is a selection of the computer's model. */
function AcceptanceDetails({ drill, scope, unit }) {
  const { openView } = useLayers(), params = drillParams(drill, scope), read = useRead('/acceptance/dashboard/drill', params)
  return (
    <Details path={[drill.name, ...drill.path.map(({ name }) => name)]} parent={PATH} read={read} file={fileOf(params)}
      sizeOf={({ count }) => `${amount(count, 'villages')}, ${amount(count, 'sites')}`} onList={() => openView({ name: 'list', drill })}
      sectionsOf={(data) => sectionsOf(data, unit, drill.stream).map((section) => ({ ...section, onOpen: (row) => openView({ name: 'details', drill: deeper(drill, section, row) }) }))} />
  )
}
function AcceptanceVillages({ drill, scope }) {
  const params = drillParams(drill, scope)
  return <VillagesList title={drill.path.at(-1)?.name ?? drill.name} parent={PATH} path="/acceptance/dashboard/villages" params={params} describe={(village) => villageLine(village, drill.stream)} file={fileOf(params)} />
}

/** The months, judged by the plan where there is one for this selection. */
function useMonths(data, { unit, scope, stream }, oneContractor) {
  const allYears = scope.year === 'all'
  const progress = useRead('/acceptance/progress', { ...scopeParams(scope), year: scope.year ?? data?.today.year }, Boolean(data) && !allYears)
  const plans = progress.fresh ? progress.data : null
  return useMemo(() => data && monthModel({
    periods: data.periods, progress: plans, stream, unit, basket: oneContractor, plan: planKind({ data, progress: plans, stream, unit, allYears, oneContractor }),
  }), [data, plans, stream, unit, allYears, oneContractor])
}

function useBoard(data, at, model, open) {
  if (!data) return null
  const { unit, stream, scope, month, params, write } = at, { periods } = data, allYears = scope.year === 'all'
  const focus = resolveFocus(monthIndex(month, periods), periods), shown = allYears ? allYearsMonth(data, stream, unit) : model.months[focus]
  const go = (changes) => write(changed(params, changes))
  const openAccepted = () => open({ root: 'approved', base: [], period: periodKey(shown), name: `${streamOf(stream).done}, ${shown.label}` })
  return {
    model, allYears, shown, view: params.get('chart') ?? 'month', onView: (view) => go({ chart: view === 'gap' ? view : null }),
    onPick: (i) => (allYears ? go({ year: periods[i].year, month: null })
      : write(changed(params, { month: periodKey(periods[i]), page: 'month' }), { push: true })),
    onStep: (by) => go({ month: periodKey(periods[focus + by]) }), canPrev: focus > 0, canNext: focus < periods.length - 1,
    steps: shown.future ? [] : stepsOf(shown, { stream, basket: model.basket }).map((step) => (
      step.key === 'accepted' && !shown.all && shown.done > 0 ? { ...step, title: `Show these ${unit}`, onOpen: openAccepted } : step)),
  }
}

/** Acceptance on a phone: ICT and CRA, together or one of them. */
export default function AcceptanceReport() {
  const { user } = useAuth(), isContractor = user.role?.name === 'Contractor'
  const at = useScope(UNITS), { unit, scope, params, write } = at
  const { key: stream, done, states } = streamOf(params.get('tab'))
  const read = useRead('/acceptance/dashboard', scopeParams(scope)), { data } = read
  const model = useMonths(data, { unit, scope, stream }, isContractor || scope.contractorId != null)
  const { view, openView } = useLayers()
  const open = (what) => openView({ name: 'details', drill: { path: [], stream, ...what } })
  const board = useBoard(data, { ...at, stream }, model, open)
  if (view?.name === 'details') return <AcceptanceDetails drill={view.drill} scope={scope} unit={unit} />
  if (view?.name === 'list') return <AcceptanceVillages drill={view.drill} scope={scope} />

  const isPast = data?.status_today_only, fields = scopeFields({ params, unit, units: UNITS, data, isContractor })
  const page = (key, label, draw) => ({ key, label, draw: () => <Loaded read={read}>{draw}</Loaded> })
  const factsOf = (month, gapView) => monthFacts(month, model, { done, gapView })
  const pages = [
    page('totals', 'Totals', () => <TotalsPage totals={totalCards(data, stream, unit)} onOpen={(key) => open(totalSelection(data, stream, key))} />),
    page('year', 'Year', () => <MonthsPage {...board} canSeeGap={!isContractor} factsOf={factsOf} note={!board.allYears && !hasDatedApprovals(data.periods, stream) && NO_DATES}
      words={{ came: model.basket ? 'Basket' : 'Tested', done: stream === 'village' ? 'Accepted' : 'Approved' }} />),
    page('month', 'Month', () => <MonthPage {...board} month={board.shown} canSeeGap={!isContractor} factsOf={factsOf} planned={stream === 'village' ? 'acceptances' : 'approvals'}
      sub={`${unit === 'villages' ? 'Villages' : 'Sites'} remaining`} />),
    page('waiting', 'Waiting', () => <WaitingPage waiting={waitingOf(data, stream, unit)} legend={states.map(({ mark, name }) => ({ mark, label: name }))} unit={unit} word="remaining" isNow={isPast}
      onOpen={() => open({ root: 'remaining', base: [], today: true, name: 'Remaining' })} />),
    page('stuck', stream === 'village' ? 'Stuck' : 'Why', () => {
      const causes = causesOf(data, stream, unit)
      return <CausesPage {...causes} empty="Nothing is rejected." isNow={isPast} onOpen={() => open({ ...causes.open, name: causes.openName })} onLine={(line) => open({ ...line.open, name: line.openName ?? line.name })} />
    }),
  ]
  const every = drillParams({ root: 'dtdone', base: [], path: [], stream }, scope)
  return (
    <Report title="Acceptance" pages={pages} fields={fields} onFields={(changes) => write(withScope(params, changes, fields))} file={{ title: 'Acceptance', note: 'One row for each drive-tested village', ...fileOf(every) }}
      switcher={<Words label="Accepted by" options={VIEWS} value={stream} onChange={(value) => write(changed(params, { tab: value === 'village' ? null : value }))} />} />
  )
}
