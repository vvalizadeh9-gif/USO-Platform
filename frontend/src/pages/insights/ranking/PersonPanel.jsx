import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import Icon from '../../../components/Icon'
import { Legend } from '../../../components/insights-kit/InsightsCard'
import { fmtCount } from '../../../components/insights-kit/format'
import { useFetch } from '../../drivetest/dashboard/hooks'
import { MEASURES, baseText, byPlan, counted, periodText, rangeOf, reasonOf, valueText, workOf } from './model'

/**
 * One person in the three rankings, the way to the next grade, and every
 * province.
 *
 * @param {{ data: object, rows: object[], person: object, league: object, params: object,
 *   onClose: () => void, onExport?: () => void, exporting: boolean }} props
 *   rows: the whole league, for "of 6"; params: what the page asked the server.
 */
export default function PersonPanel({ data, rows, person, league, params, onClose, onExport, exporting }) {
  const { data: parts, error, reload } = useFetch('/kpi/ranking/grade/person', { ...params, group: league.value, person: person.name })
  const empty = !parts?.provinces.length
  return (
    <DetailsDrawer path={[{ key: person.name, name: person.name }]} onStep={() => {}} onClose={onClose}
      summary={`${league.one}, ${workOf(data).label}, ${periodText(data)}`}
      footer={onExport && (
        <button type="button" className="ik-second-button" aria-busy={exporting} disabled={empty} onClick={exporting ? undefined : onExport}>
          <Icon name="download" size={20} />{exporting ? 'Preparing' : 'Export villages'}
        </button>
      )}>
      <Standing rows={rows} person={person} />
      <h3>Grade</h3>
      <GradePart data={data} person={person} />
      <BasePart data={data} person={person} />
      <h3>{byPlan(data) ? `${workOf(data).done === 'tested' ? 'Tested' : 'Approved'} by province` : 'By province'}</h3>
      {error && <p role="alert">Could not load the provinces. <button type="button" className="ik-second-button" onClick={reload}>Try again</button></p>}
      {!error && !parts && <p className="ik-quiet" role="status">Loading…</p>}
      {!error && parts && <Provinces data={data} rows={parts.provinces} />}
    </DetailsDrawer>
  )
}

function Standing({ rows, person }) {
  return (
    <div className="rank-standing">
      {MEASURES.map(({ key, name }) => (
        <div key={key}>
          <small>{name}</small>
          <strong>{valueText(person, key)}</strong>
          {person.places[key]
            ? <span>Place <b>{person.places[key]}</b> of {rows.filter((r) => r.places[key]).length}</span>
            : <span>{reasonOf(person)}</span>}
        </div>
      ))}
    </div>
  )
}

function noGradeText(data, person) {
  if (person.reason === 'no_plan') return 'There is no approved plan for this period, so there is no grade.'
  if (person.reason === 'too_early') return 'Nothing is planned by today yet, so there is no grade.'
  return `Fewer than ${data.limits.min_base[data.span]} to compare with, so there is no grade.`
}

function GradePart({ data, person }) {
  if (!person.grade) return <p className="ik-quiet">{noGradeText(data, person)}</p>
  const { grades } = data.limits
  const { unit, done } = workOf(data)
  return (
    <>
      <ol className="rank-grades">
        {grades.map(({ grade }, i) => (
          <li key={grade} aria-current={grade === person.grade || undefined}><b>{grade}</b><small>{rangeOf(grades, i)}</small></li>
        ))}
      </ol>
      <p className="ik-quiet">
        {person.to_next
          ? <><b>{counted(person.to_next.count, `more ${unit}`)}</b> {done} would {data.is_open ? 'bring' : 'have brought'} grade {person.to_next.grade}.</>
          : 'The best grade.'}
      </p>
    </>
  )
}

/** The numbers behind the percentage, and what is left out of them. */
function BasePart({ data, person }) {
  const { unit, done } = workOf(data)
  const { early, months_without_plan: missing } = person
  if (!person.base && !early) return null
  return (
    <p className="ik-quiet">
      {person.base > 0 && <><b>{fmtCount(person.qty)}</b> {done}, against <b>{fmtCount(person.base)}</b> {byPlan(data) && 'in the '}{baseText(data)}.</>}
      {early > 0 && <> <b>{counted(early, `more ${unit}`)}</b> {early === 1 ? 'is not due yet and does' : 'are not due yet and do'} not count.</>}
      {missing > 0 && <> <b>{counted(missing, 'month')}</b> {missing === 1 ? 'has' : 'have'} no approved plan: the work done there still counts, so the percentage is higher.</>}
    </p>
  )
}

/** A plan has no provinces, so one month and the year show only what was done. */
function Provinces({ data, rows }) {
  if (!rows.length) return <p className="ik-quiet">Nothing {workOf(data).done} in this period.</p>
  const most = Math.max(1, ...rows.map((row) => row.base ?? row.qty))
  const width = (n) => ({ width: `${(n / most) * 100}%` })
  return (
    <>
      {!byPlan(data) && <Legend items={[{ mark: 'accepted', label: 'Done' }, { mark: 'missed', label: 'Not done' }]} />}
      <ul className="rank-provinces">
        {rows.map(({ name, qty, base }) => (
          <li key={name}>
            <span title={name}>{name}</span>
            <u aria-hidden="true"><i className="is-done" style={width(qty)} />{base !== null && <i className="is-left" style={width(base - qty)} />}</u>
            <b>{fmtCount(qty)}</b>
            <small>{base !== null && `of ${fmtCount(base)}`}</small>
          </li>
        ))}
      </ul>
    </>
  )
}
