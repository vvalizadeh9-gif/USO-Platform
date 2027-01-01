import { useMemo, useState } from 'react'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { useFetch } from '../../drivetest/dashboard/hooks'
import GradeGuide from './GradeGuide'
import PersonPanel from './PersonPanel'
import RankingFilters from './RankingFilters'
import RankingBoard from './RankingBoard'
import { WORKS, gradeParams, isEmpty, leagueOf, monthsOf, periodText, workOf } from './model'
import { useRankingView } from './useRankingView'
import '../../../styles/ranking.css'

/** The title's choice of work. */
const SWITCH = WORKS.map(({ value, label, short }) => ({ value, label: { dt: label, both: 'Both accepted' }[value] ?? short }))

/** The panel that is open: nobody, the guide, or one person. */
const GUIDE = { guide: true }

/**
 * Insights › Ranking (UEP-79, redrawn in UEP-124): one league for one kind of
 * work, a line per person with the grade, the share and what the next grade
 * takes. Figures, grades and places from `GET /kpi/ranking/grade`.
 */
export default function RankingPage() {
  const { user } = useAuth()
  const { view, change, clear } = useRankingView()
  const params = gradeParams(view)
  const { data, error, fresh, reload } = useFetch('/kpi/ranking/grade', params)
  const months = useMemo(() => monthsOf(data), [data])
  const page = useFileExport()
  const villages = useFileExport()
  const [panel, setPanel] = useState(null)
  const mayExport = can(user, FEATURE.EXPORTS)
  const league = leagueOf(view)
  const rows = data?.groups[league.value]
  const person = panel?.name && rows?.find((row) => row.name === panel.name)
  const here = useMemo(() => rows && {
    label: league.label,
    items: rows.map(({ name }) => ({ key: `ranking:${name}`, label: name, onPick: () => setPanel({ name }) })),
  }, [league, rows])
  const close = () => setPanel(null)

  return (
    <InsightsPage
      title="Ranking"
      className="is-calm"
      switcher={<WordSwitch label="Work" options={SWITCH} value={view.work} onChange={(work) => change({ work })} />}
      filters={<RankingFilters view={view} months={months} onChange={change} onClear={clear} />}
      onExport={mayExport ? () => page.save('/kpi/ranking/grade.xlsx', params, 'UEP-Ranking.xlsx') : undefined}
      exporting={page.busy}
      here={here}
    >
      {error && <InsightsFailed error={error} what="Ranking" onRetry={reload} />}
      {!error && !data && <Bones />}
      {!error && data && (isEmpty(rows)
        ? <Nothing data={data} />
        : <RankingBoard data={data} rows={rows} league={league} onLeague={(value) => change({ league: value })}
            onOpen={(name) => setPanel({ name })} onHelp={() => setPanel(GUIDE)} />)}
      {data && panel?.guide && <GradeGuide limits={data.limits} onClose={close} />}
      {fresh && person && (
        <PersonPanel data={data} rows={rows} person={person} league={league} params={params} onClose={close} exporting={villages.busy}
          onExport={mayExport
            ? () => villages.save('/kpi/ranking/grade/person.xlsx', { ...params, group: league.value, person: person.name }, 'UEP-Ranking.xlsx')
            : undefined} />
      )}
    </InsightsPage>
  )
}

function Nothing({ data }) {
  return (
    <section className="ik-card rank-empty" aria-label="Ranking">
      <b>Nothing to rank yet</b>
      <span>No {workOf(data).label} work to count: {periodText(data)}.</span>
    </section>
  )
}

function Bones() {
  return (
    <>
      <div className="rk-tops">{['all', 'grades'].map((key) => <div key={key} className="ik-card ik-bones"><i /><i /></div>)}</div>
      <div className="ik-card ik-bones rank-bones"><i /><i /></div>
      <p className="sr-only" role="status">Loading Ranking</p>
    </>
  )
}
