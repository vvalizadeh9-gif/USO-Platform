import { useMemo } from 'react'
import { GradeRules } from '../../../pages/insights/ranking/GradeGuide'
import {
  LEAGUES, SPANS, WORKS, gradeParams, monthChange, monthKey, monthOptions, monthsOf, readView, writeView,
} from '../../../pages/insights/ranking/model'
import { Pick } from '../../kit/Controls'
import { useLayers, useSearch } from '../../shell/history'
import Sheet from '../../shell/Sheet'
import { Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import Report from '../shared/Report'
import { LeaguePage } from './LeaguePage'
import PersonPage from './PersonPage'

const SHORT = { regional_manager: 'Managers' }

/** Ranking on a phone: a page for each league, by quantity, percentage or grade. */
export default function RankingReport() {
  const [params, write] = useSearch(), view = useMemo(() => readView(params), [params])
  const asked = gradeParams(view), read = useRead('/kpi/ranking/grade', asked), months = monthsOf(read.data)
  const { view: over, sheet, openView, openSheet } = useLayers()
  const change = (next) => {
    const address = writeView({ ...view, ...next })
    if (params.get('page')) address.set('page', params.get('page'))
    write(address)
  }
  if (over) return <PersonPage read={read} league={LEAGUES.find(({ value }) => value === over.league)} name={over.person} params={asked} />

  const chosen = view.month ? view : months.open
  const tools = (
    <div className="pn-tools">
      <Pick label="Work" options={WORKS} value={view.work} onChange={(work) => change({ work })} />
      <Pick label="Period" options={SPANS} value={view.span} onChange={(span) => change({ span })} />
      <Pick label="Month" options={monthOptions(months, chosen)} value={monthKey(chosen)} onChange={(key) => change(monthChange(key, months))} />
    </div>
  )
  const pages = LEAGUES.map((league) => ({
    key: league.value, label: SHORT[league.value] ?? league.label,
    draw: () => (
      <Loaded read={read}>
        {(data) => <LeaguePage data={data} rows={data.groups[league.value]} league={league} onOpen={(person) => openView({ name: 'person', league: league.value, person })} onHelp={() => openSheet({ name: 'grades' })} />}
      </Loaded>
    ),
  }))
  return (
    <Report title="Ranking" pages={pages} start={view.league} switcher={tools} file={{ title: 'Ranking', note: 'The three leagues with their grades', name: 'UEP-Ranking.xlsx', path: '/kpi/ranking/grade.xlsx', params: asked }}>
      {sheet?.name === 'grades' && read.data && <Sheet title="How the grade works" note="Percentage first, then quantity"><div className="pn-rules"><GradeRules limits={read.data.limits} /></div></Sheet>}
    </Report>
  )
}
