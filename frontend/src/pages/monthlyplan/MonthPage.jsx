import { Link } from 'react-router-dom'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { currentShamsiPeriod } from '../../lib/shamsi'
import Board from './Board'
import { groupsOf, paceOf } from './board'
import { BoardState, Pace } from './parts'
import { monthEn } from './period'
import { KEYS } from './streams'
import { useBoard } from './useBoard'

/** The running month against both PIPs, on the same board. */
export default function MonthPage({ canDecide }) {
  const period = currentShamsiPeriod()
  const { boards, error, reload } = useBoard(period)
  const data = boards?.[0]
  const title = `${monthEn(period.month)} PIP`
  if (!data) return <InsightsPage title={title} className="pb-page pl-page"><BoardState error={error} onRetry={reload} /></InsightsPage>

  const groups = groupsOf(data, { coordinator: 'Done by coordinator', contractor: 'Done by contractor' })
  const cellOf = (r, k) => paceOf(r.streams[k].done, r.streams[k].pip, data)
  const total = (side, k, field) => groups.find((g) => g.side === side).rows.reduce((n, r) => n + (r.streams[k][field] ?? 0), 0)
  const sumOf = (side, k) => paceOf(total(side, k, 'done'), total(side, k, 'pip') || null, data)
  const lateIn = (r) => KEYS.filter((k) => cellOf(r, k).late).length
  const late = data.coordinators.filter(lateIn).sort((a, b) => lateIn(b) - lateIn(a))
  const aside = (side, k) => {
    const x = sumOf(side, k)
    if (x.pip == null) return <span className="pb-of">No PIP yet</span>
    return <><span className="pb-of">of {x.pip}</span><span className={`pb-gap ${x.late ? 'is-short' : 'is-good'}`}>Ends at {x.end}</span></>
  }
  let word = late.length ? `Most behind: ${late.slice(0, 2).map((r) => r.name).join(', ')}` : 'Every coordinator is on pace'
  if (!data.assigned) word = canDecide ? <Link className="wk-link" to={`/monthly-plan?year=${period.year}&month=${period.month}`}>Assign the PIPs of this month</Link> : null
  return (
    <InsightsPage title={title} className="pb-page pl-page" aside={<b>Day {data.day} of {data.days}</b>}>
      <Board groups={groups} of={(side, r, k) => r.streams[k].done} aside={aside}
        cell={(side, r, k) => <Pace x={cellOf(r, k)} at={(data.day / data.days) * 100} />}
        scale={(side, k) => Math.max(1, total(side, k, 'pip'), total(side, k, 'done'))}
        foot={<p className="pb-legend"><span className="is-mark" />Even pace today{word && <em>{word}</em>}</p>} />
    </InsightsPage>
  )
}
