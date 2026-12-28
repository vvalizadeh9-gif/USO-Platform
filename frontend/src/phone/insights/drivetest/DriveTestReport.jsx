import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { amount } from '../../../components/insights-kit/format'
import { monthIndex, periodKey, resolveFocus } from '../../../components/insights-kit/periods'
import { useAuth } from '../../../context/AuthContext'
import {
  OTHERS, WAITING_LEGEND, allYearsMonth, cameName, deeper, doneInMonth, drillParams, monthFacts, monthModel, namedNote, problematic, reasonsOf, rootName, scopeParams,
  sectionsOf, siteListFor, sitesOf, stepsOf, totalSelection, totalsOf, waitingOf,
} from '../../../pages/drivetest/dashboard/model'
import Details from '../../lists/Details'
import { changed, useLayers } from '../../shell/history'
import { Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import { CausesPage, MonthPage, MonthsPage, TotalsPage, WaitingPage } from '../shared/FlowPages'
import Report from '../shared/Report'
import { scopeFields, useScope, withScope } from '../shared/useScope'
import SiteIds from './SiteIds'

const UNITS = ['sites', 'villages'], PATH = '/reports/drive-test'

/** The sites behind one number: `drill` is a selection of the computer's model. */
function DriveTestDetails({ drill, scope, unit, summary }) {
  const navigate = useNavigate(), { openView } = useLayers()
  const params = drillParams(drill, scope), read = useRead('/drive-test/dashboard/drill', params)
  const list = siteListFor(drill, scope, summary?.today.year)
  return (
    <Details path={[rootName(drill.root, summary), ...drill.filters.map(({ label }) => label)]} parent={PATH} read={read}
      sizeOf={({ count }) => `${amount(count, 'sites')}, ${amount(count, 'villages')}`}
      noteOf={(data) => data.status_today_only && "The status is today's: past status cannot be rebuilt."}
      topOf={(data) => <SiteIds sites={sitesOf(data)} note={namedNote(data, drill.root)} />}
      sectionsOf={(data) => sectionsOf(data, unit).map((section) => ({
        ...section, onOpen: section.drillable ? (row) => openView({ name: 'details', drill: deeper(drill, section, row) }) : undefined }))}
      onList={list ? () => navigate(list) : undefined} file={{ name: 'dt-sites.xlsx', path: '/drive-test/dashboard/drill/export', params }} />
  )
}

/** Everything the pages read, worked out once from the answer. */
function useBoard(data, { unit, month, params, write }, open) {
  const model = useMemo(() => data && monthModel(data, unit), [data, unit])
  if (!data) return null
  const { periods } = data, allYears = data.year == null, focus = resolveFocus(monthIndex(month, periods), periods)
  const go = (changes) => write(changed(params, changes))
  const shown = allYears ? allYearsMonth(data, unit) : model.months[focus]
  return {
    model, allYears, shown, view: params.get('chart') ?? 'month', onView: (view) => go({ chart: view === 'gap' ? view : null }),
    onPick: (i) => (allYears ? go({ year: periods[i].year, month: null })
      : write(changed(params, { month: periodKey(periods[i]), page: 'month' }), { push: true })),
    onStep: (by) => go({ month: periodKey(periods[focus + by]) }), canPrev: focus > 0, canNext: focus < periods.length - 1,
    steps: shown.future ? [] : stepsOf(shown, model).map((step) => (
      step.key === 'tested' && !allYears && shown.done > 0 ? { ...step, title: `Show these ${unit}`, onOpen: () => open({ root: 'dtdone', filters: [doneInMonth(shown)] }) } : step)),
  }
}

/** Drive test on a phone: the computer's dashboard in five short pages. */
export default function DriveTestReport() {
  const { user } = useAuth(), isContractor = user.role?.name === 'Contractor'
  const at = useScope(UNITS), { unit, scope, params, write } = at
  const read = useRead('/drive-test/dashboard', scopeParams(scope)), { data } = read
  const { view, openView } = useLayers()
  const open = (drill) => openView({ name: 'details', drill })
  const board = useBoard(data, at, open)
  if (view?.name === 'details') return <DriveTestDetails drill={view.drill} scope={scope} unit={unit} summary={data} />

  const isPast = data?.status_today_only, fields = scopeFields({ params, unit, units: UNITS, data, isContractor })
  const page = (key, label, draw) => ({ key, label, draw: () => <Loaded read={read}>{draw}</Loaded> })
  const factsOf = (month, isGap) => monthFacts(month, board.model, isGap)
  const pages = [
    page('totals', 'Totals', () => <TotalsPage totals={totalsOf(data)} note={isPast && 'Pending as of today'} onOpen={(key) => open(totalSelection(key))} />),
    page('year', 'Year', () => <MonthsPage {...board} canSeeGap={!isContractor} factsOf={factsOf} words={{ came: board.model.basket ? 'Basket' : cameName(data), done: 'Tested' }} />),
    page('month', 'Month', () => <MonthPage {...board} month={board.shown} canSeeGap={!isContractor} factsOf={factsOf} planned="drive tests"
      sub={`${unit === 'villages' ? 'Villages' : 'Sites'} ${board.model.basket && !board.allYears ? 'in the basket' : 'pending'}`} />),
    page('waiting', 'Waiting', () => <WaitingPage waiting={waitingOf(data, unit)} legend={WAITING_LEGEND} unit={unit} word="pending" isNow={isPast} onOpen={() => open({ root: 'pending', filters: [], today: true })} />),
    page('why', 'Why', () => <CausesPage title="Why problematic" lines={reasonsOf(data, unit)} empty="No problematic sites" isNow={isPast} onOpen={() => open(problematic())}
      onLine={({ key }) => open(key === OTHERS ? problematic() : problematic(key))} />),
  ]
  const provinceOnly = scopeParams({ provinceId: scope.provinceId })
  return (
    <Report title="Drive test" pages={pages} fields={fields} onFields={(changes) => write(withScope(params, changes, fields))}
      file={{ title: 'Drive test', note: scope.provinceId ? 'Delivery of the province you chose' : 'Delivery of all provinces', name: 'dt-delivery.xlsx', path: '/drive-test/export', params: provinceOnly }} />
  )
}
