import { shortProvince } from '../../../lib/provinceNames'
import InsightsCard, { Legend } from '../../../components/insights-kit/InsightsCard'
import SelectField from '../../../components/insights-kit/SelectField'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import { useFetch } from '../../drivetest/dashboard/hooks'
import CardState from './CardState'
import GroupField from './GroupField'
import { amount, columnsOf, measuresFor, rankingOf } from './model'

const NEAR = 5 // points under the country that are not worth a color
const NAMES = { province: ['province', 'provinces'], region: ['CRA region', 'CRA regions'], contractor: ['contractor', 'contractors'], coordinator: ['coordinator', 'coordinators'], rm: ['regional manager', 'regional managers'] }

export default function NationalView({ scopeParams, own, by, groupOptions, onBy, measure, onMeasure, canOpen, onOpenMember }) {
  const { data, error, reload } = useFetch('/kpi/status/national', { ...scopeParams, group_by: by })
  const ranking = data && rankingOf(data, measure)
  // The furthest behind comes first: this page asks who needs help.
  const rows = ranking && [...ranking.rows].sort((a, b) => a.few - b.few || a.value - b.value || b.missing - a.missing)
  const goal = ranking?.goal ?? null
  return (
    <InsightsCard area="rank" title={own ? 'Your provinces' : 'Against national'}
      beside={goal != null && <Legend items={[{ mark: 'plan', label: <>National <b>{Math.round(goal)}%</b></> }, { mark: 'accepted', label: 'Done' }, { mark: 'missed', label: 'Gap' }, ...(rows.some((r) => r.few) ? [{ mark: 'notFiled', label: 'Too few to compare' }] : [])]} />}
      tools={(
        <>
          <SelectField label="Measure" options={measuresFor(own)} value={measure} onChange={onMeasure} />
          <GroupField options={groupOptions} value={by} onChange={onBy} />
        </>
      )}>
      {error || !data ? <CardState error={error} onRetry={reload} /> : (
        <>
          {goal != null && <Answer rows={rows} by={data.group_by} />}
          <Ranks rows={rows} goal={goal} top={ranking.top} own={own} onOpen={canOpen(data.group_by) ? (key) => onOpenMember(data.group_by, key) : null} />
        </>
      )}
    </InsightsCard>
  )
}

/** Where a push helps most, in one sentence. */
function Answer({ rows, by }) {
  const behind = rows.filter((r) => r.missing > 0), all = behind.reduce((n, r) => n + r.missing, 0)
  const [one, many] = NAMES[by]
  if (!behind.length) return <p className="sn-answer">Nobody is under national.</p>
  const first = [...behind].sort((a, b) => b.missing - a.missing).slice(0, behind.length > 7 ? 5 : 1), n = first.reduce((s, r) => s + r.missing, 0)
  return (
    <p className="sn-answer"><b>{behind.length}</b> {behind.length === 1 ? `${one} is` : `${many} are`} under national, <b>{fmtCount(all)}</b> {behind[0].unit} short.{' '}
      {behind.length > 1 && <><b>{fmtCount(n)}</b> of them are {by === 'province' || by === 'region' ? 'in' : 'with'} {first.map((r) => shortProvince(r.name)).join(', ').replace(/, ([^,]*)$/, ' and $1')}.</>}
    </p>
  )
}

function Ranks({ rows, goal, top, own, onOpen }) {
  const tipOf = useTip()
  const columns = columnsOf(rows), at = (v) => `${(v / top) * 100}%`
  if (!rows.length) return <p className="ik-note">Nothing to show here.</p>
  return (
    <div className={`st-ranks sn-ranks${goal == null ? ' is-alone' : ''}`} style={{ '--cols': columns.length, '--n': columns[0].length }} tabIndex={0} role="group" aria-label="Furthest behind first">
      {columns.map((column, i) => (
        <ol key={column[0].key} start={i * columns[0].length + 1}>
          {goal != null && <li className="st-goal" aria-hidden="true"><s style={{ left: at(goal) }} /></li>}
          {column.map((row) => {
            const far = row.missing > 0 && Math.round(goal) - Math.round(row.value) > NEAR
            const spoken = [`${row.name}: ${row.percent}, ${fmtCount(row.count)} of ${amount(row.of, row.unit)}`, row.missing > 0 && `${fmtCount(row.missing)} short of national`, !own && row.few && 'too few to compare'].filter(Boolean).join(', ')
            const tip = tipOf({ title: row.name, under: true, rows: [{ label: `${fmtCount(row.count)} of ${amount(row.of, row.unit)}`, value: row.percent }] })
            const drawing = (
              <>
                <span>{shortProvince(row.name)}</span>
                <u>{row.missing > 0 && <i className="is-missed" style={{ width: at(goal) }} />}<i className={row.few ? 'is-notFiled' : 'is-accepted'} style={{ width: at(row.value) }} /></u>
                <b className={far ? 'is-behind' : undefined}>{row.percent}</b>
                {goal != null && <small>{row.missing > 0 && <><b>{fmtCount(row.missing)}</b> short</>}</small>}
              </>
            )
            return (
              <li key={row.key}>{onOpen && row.named
                ? <button type="button" className="st-rank" aria-label={`${spoken}. Show why the rest is not done`} onClick={() => onOpen(row.key)} {...tip}>{drawing}</button>
                : <div className="st-rank" role="img" aria-label={spoken} {...tip}>{drawing}</div>}
              </li>
            )
          })}
        </ol>
      ))}
    </div>
  )
}
