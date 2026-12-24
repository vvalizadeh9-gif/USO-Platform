// The sentences about one person, for the computer's panel and the phone's page.
import { fmtCount } from '../../../components/insights-kit/format'
import { baseText, byPlan, counted, workOf } from './model'

function noGradeText(data, person) {
  if (person.reason === 'no_plan') return 'There is no approved plan for this period, so there is no grade.'
  if (person.reason === 'too_early') return 'Nothing is planned by today yet, so there is no grade.'
  return `Fewer than ${data.limits.min_base[data.span]} to compare with, so there is no grade.`
}

/** The way to the next grade, or why there is no grade. */
export function NextGrade({ data, person }) {
  const { unit, done } = workOf(data)
  if (!person.grade) return noGradeText(data, person)
  if (!person.to_next) return 'The best grade.'
  return <><b>{counted(person.to_next.count, `more ${unit}`)}</b> {done} would {data.is_open ? 'bring' : 'have brought'} grade {person.to_next.grade}.</>
}

/** The numbers behind the percentage, and what is left out of them. */
export function Basis({ data, person }) {
  const { unit, done } = workOf(data)
  const { early, months_without_plan: missing } = person
  return (
    <>
      {person.base > 0 && <><b>{fmtCount(person.qty)}</b> {done}, against <b>{fmtCount(person.base)}</b> {byPlan(data) && 'in the '}{baseText(data)}.</>}
      {early > 0 && <> <b>{counted(early, `more ${unit}`)}</b> {early === 1 ? 'is not due yet and does' : 'are not due yet and do'} not count.</>}
      {missing > 0 && <> <b>{counted(missing, 'month')}</b> {missing === 1 ? 'has' : 'have'} no approved plan: the work done there still counts, so the percentage is higher.</>}
    </>
  )
}
