import { shortProvince } from '../../../lib/provinceNames'
import InsightsCard, { Legend } from '../../../components/insights-kit/InsightsCard'
import SelectField from '../../../components/insights-kit/SelectField'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import { useFetch } from '../../drivetest/dashboard/hooks'
import CardState from './CardState'
import GroupField from './GroupField'
import { amount, columnsOf, measuresFor, rankingOf } from './model'

/**
 * Against national: everybody ranked on one step. Green is done, the black
 * line is the country, pale red is the gap up to it. A contractor sees its own
 * provinces with nothing to compare with.
 *
 * @param {{ canOpen: (by: string) => boolean, onOpenMember: (by: string, key: string) => void }} props
 *   canOpen: whether this user may look at one member of that grouping.
 */
export default function NationalView({ scopeParams, own, by, groupOptions, onBy, measure, onMeasure, canOpen, onOpenMember }) {
  const { data, error, reload } = useFetch('/kpi/status/national', { ...scopeParams, group_by: by })
  const ranking = data && rankingOf(data, measure)
  return (
    <InsightsCard area="rank" title={own ? 'Your provinces' : 'Against national'} beside={ranking?.goal != null && <RankLegend {...ranking} />}
      tools={(
        <>
          <SelectField label="Measure" options={measuresFor(own)} value={measure} onChange={onMeasure} />
          <GroupField options={groupOptions} value={by} onChange={onBy} />
        </>
      )}>
      {error || !data
        ? <CardState error={error} onRetry={reload} />
        : <Ranks {...ranking} own={own} onOpen={canOpen(data.group_by) ? (key) => onOpenMember(data.group_by, key) : null} />}
    </InsightsCard>
  )
}

function RankLegend({ goal, rows }) {
  const items = [
    { mark: 'plan', label: <>National <b>{Math.round(goal)}%</b></> },
    { mark: 'accepted', label: 'Done' },
    { mark: 'missed', label: 'Gap to national' },
  ]
  if (rows.some((row) => row.few)) items.push({ mark: 'notFiled', label: 'Too few to compare' })
  return <Legend items={items} />
}

function Ranks({ goal, top, rows, own, onOpen }) {
  const columns = columnsOf(rows)
  const at = (value) => `${(value / top) * 100}%`
  if (!rows.length) return <p className="ik-note">Nothing to show here.</p>
  return (
    <div className="st-ranks" style={{ '--cols': columns.length }} tabIndex={0} role="group" aria-label="Ranking">
      {columns.map((column, i) => (
        <ol key={column[0].key} start={i * columns[0].length + 1}>
          {goal != null && <li className="st-goal" aria-hidden="true"><s style={{ left: at(goal) }} /></li>}
          {column.map((row) => <RankRow key={row.key} row={row} goal={goal} at={at} own={own} onOpen={row.named ? onOpen : null} />)}
        </ol>
      ))}
    </div>
  )
}

function tipFor(row, own) {
  const rows = [{ label: `${fmtCount(row.count)} of ${amount(row.of, row.unit)}`, value: row.percent }]
  if (!own && row.few) rows.push({ label: 'Too few to compare' })
  if (row.missing > 0) rows.push({ label: `${row.unit === 'sites' ? 'Sites' : 'Villages'} short of national`, value: fmtCount(row.missing) })
  return { title: row.name, under: true, rows }
}

function RankRow({ row, goal, at, own, onOpen }) {
  const tipOf = useTip()
  const behind = row.missing > 0
  const spoken = [
    `${row.name}: ${row.percent}, ${fmtCount(row.count)} of ${amount(row.of, row.unit)}`,
    behind && `${fmtCount(row.missing)} short of national`,
    !own && row.few && 'too few to compare',
  ].filter(Boolean).join(', ')
  const drawing = (
    <>
      <span>{shortProvince(row.name)}</span>
      <u>
        {behind && <i className="is-missed" style={{ width: at(goal) }} />}
        <i className={row.few ? 'is-notFiled' : 'is-accepted'} style={{ width: at(row.value) }} />
      </u>
      <b className={behind ? 'is-behind' : undefined}>{row.percent}</b>
    </>
  )
  const tip = tipOf(tipFor(row, own))
  return (
    <li>
      {onOpen
        ? <button type="button" className="st-rank" aria-label={`${spoken}. Show why the rest is not done`} onClick={() => onOpen(row.key)} {...tip}>{drawing}</button>
        : <div className="st-rank" role="img" aria-label={spoken} {...tip}>{drawing}</div>}
    </li>
  )
}
