import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import DayPicker from '../../../components/insights-kit/DayPicker'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useEscape } from '../../../components/insights-kit/useEscape'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { useFetch } from '../../drivetest/dashboard/hooks'
import DidList from './DidList'
import DidTable from './DidTable'
import { PERIODS, listParams, periodChange, periodParams, readView, spanOf, stepChange, tabOf, takeChange, writeView } from './board'
import { useActivityFeed } from './useActivityFeed'
import '../../../styles/activity.css'

/**
 * Insights › Activity (Daybook until UEP-78, redrawn in UEP-124): what each
 * one did in some days, step by step. Figures from `GET /kpi/daybook/table`;
 * the list beside them from `/feed`. A name or a number narrows the list,
 * never the table.
 */
export default function ActivityPage() {
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const [params, setParams] = useSearchParams()
  const view = useMemo(() => readView(params, own), [params, own])
  const change = useCallback((next, options) => setParams(writeView({ ...view, ...next }, own), options), [own, setParams, view])
  const narrow = useCallback((next) => change(next, { replace: true }), [change])
  const all = useCallback(() => narrow({ who: null, step: null }), [narrow])
  const [calendar, setCalendar] = useState(false)

  const asked = periodParams(view)
  const { data, error, reload } = useFetch('/kpi/daybook/table', { ...asked, lens: view.lens })
  const feed = useActivityFeed(listParams(view), Boolean(data?.period.current))
  const span = data && spanOf(data.period)
  const file = useFileExport()
  const list = useFileExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const columns = tabOf(view).columns
  useEscape(Boolean(view.who || view.step), all)

  /** Everything together, so the list never says more than the table. */
  const refresh = () => {
    reload()
    return feed.refresh()
  }
  const go = (way) => {
    const next = span && stepChange(way, view, data.period, span)
    return next ? () => change(next) : undefined
  }
  const setPeriod = (period) => {
    if (span) change(periodChange(period, view, span))
    setCalendar(period === 'custom')
  }
  const pick = (who, step) => narrow(who === view.who && step === view.step ? { who: null, step: null } : { who, step })
  const names = [view.who && (data?.rows.find((row) => row.key === view.who)?.label ?? view.who), columns.find(({ key }) => key === view.step)?.name]

  return (
    <InsightsPage
      title="Activity"
      className="is-calm"
      switcher={<WordSwitch label="Period" options={PERIODS} value={view.period} onChange={setPeriod} />}
      filters={(
        <DayPicker arrows label={data?.period.label} days={span ? { ...span, all: 'All recorded' } : undefined} open={calendar} onOpen={setCalendar}
          onTake={(from, to) => { setCalendar(false); change(takeChange(from, to, span.today)) }} before={go(-1)} after={go(1)} />
      )}
      onExport={mayExport ? () => file.save('/kpi/daybook/export.xlsx', asked, 'UEP-Activity.xlsx') : undefined}
      exporting={file.busy}
    >
      {error && <InsightsFailed error={error} what="Activity" onRetry={refresh} />}
      {!error && !data && <Bones />}
      {!error && data && (
        <div className="mo-board">
          <DidTable data={data} view={view} span={span} own={own} onPick={pick}
            onTab={(tab) => change({ tab, step: null })} onLens={(lens) => change({ lens, who: null, step: null })} />
          <DidList feed={feed} view={view} many={span.from < span.to} chip={names.filter(Boolean).join(', ')} onClear={all} onNews={refresh}
            onExport={mayExport ? () => list.save('/kpi/daybook/feed.xlsx', listParams(view), 'UEP-Activity.xlsx') : undefined} exporting={list.busy} />
        </div>
      )}
    </InsightsPage>
  )
}

function Bones() {
  return (
    <>
      <div className="mo-board">{['table', 'list'].map((key) => <div key={key} className="ik-card ik-bones"><i /><i /></div>)}</div>
      <p className="sr-only" role="status">Loading Activity</p>
    </>
  )
}
