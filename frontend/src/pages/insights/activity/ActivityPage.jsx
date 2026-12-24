import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useEscape } from '../../../components/insights-kit/useEscape'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { useFetch } from '../../drivetest/dashboard/hooks'
import ActivityList from './ActivityList'
import ActivityTable from './ActivityTable'
import ActivityTotals from './ActivityTotals'
import PeriodStepper from './PeriodStepper'
import { PERIODS, TOTALS, filterName, isFiltered, listParams, periodParams } from './model'
import { useActivityFeed } from './useActivityFeed'
import { useActivityView } from './useActivityView'
import '../../../styles/activity.css'

/**
 * Insights › Activity (Daybook until UEP-78): who did what on a day, in a week
 * or in a month. Figures from `GET /kpi/daybook/summary`; the list beside them
 * from `/feed`. A number filters the list, never the cards or the table.
 */
export default function ActivityPage() {
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const { view, setPeriod, setDay, setLens, pick, clear } = useActivityView(own)
  const asked = periodParams(view)
  const { data, error, reload } = useFetch('/kpi/daybook/summary', { ...asked, lens: view.lens })
  const feed = useActivityFeed(listParams(view), Boolean(data?.period.current))
  const page = useFileExport()
  const list = useFileExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const filtered = isFiltered(view)
  useEscape(filtered, clear)
  /** Everything together, so the list never says more than the cards. */
  const refresh = () => {
    reload()
    return feed.refresh()
  }

  return (
    <InsightsPage
      title="Activity"
      view={[view.period, view.from, view.lens].join('|')}
      switcher={<WordSwitch label="Period" options={PERIODS} value={view.period} onChange={setPeriod} />}
      filters={<PeriodStepper unit={view.period} period={data?.period} onDay={setDay} />}
      onExport={mayExport ? () => page.save('/kpi/daybook/export.xlsx', asked, 'UEP-Activity.xlsx') : undefined}
      exporting={page.busy}
    >
      {error && <InsightsFailed error={error} what="Activity" onRetry={refresh} />}
      {!error && !data && <Bones />}
      {!error && data && (
        <>
          <ActivityTotals totals={data.totals} view={view} onPick={pick} />
          <div className="act-board">
            <ActivityTable data={data} own={own} view={view} onLens={setLens} onPick={pick} />
            <ActivityList feed={feed} view={view} chip={filtered ? filterName(view, data.rows) : ''} onClear={clear} onNews={refresh}
              onExport={mayExport ? () => list.save('/kpi/daybook/feed.xlsx', listParams(view), 'UEP-Activity.xlsx') : undefined}
              exporting={list.busy} />
          </div>
        </>
      )}
    </InsightsPage>
  )
}

function Bones() {
  const bones = (area) => <div key={area} className={`ik-card ik-bones is-${area}`}><i /><i /></div>
  return (
    <>
      <div className="ik-totals act-totals is-bones">{TOTALS.map(({ key }) => bones(key))}</div>
      <div className="act-board">{['who', 'feed'].map(bones)}</div>
      <p className="sr-only" role="status">Loading Activity</p>
    </>
  )
}
