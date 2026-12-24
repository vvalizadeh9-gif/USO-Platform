import { fmtCount } from '../../../components/insights-kit/format'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { MEASURES, byPlan, hasBasis, periodText, provincesTitle, rangeOf, reasonOf, valueText, workOf } from '../../../pages/insights/ranking/model'
import { Basis, NextGrade } from '../../../pages/insights/ranking/PersonText'
import { CardHead, Legend, Lines } from '../../kit/Figures'
import { BarHead } from '../../kit/Heads'
import { TONE } from '../../kit/tones'
import ExportButton from '../../lists/ExportButton'
import { useGoBack } from '../../shell/history'
import Screen from '../../shell/Screen'
import { Empty, Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'

/** The three rankings of one person. */
function Standing({ rows, person }) {
  return (
    <dl className="pn-facts3">
      {MEASURES.map(({ key, name }) => (
        <div key={key}>
          <dt>{name}</dt>
          <dd>{valueText(person, key)}<small>{person.places[key] ? `Place ${person.places[key]} of ${rows.filter((row) => row.places[key]).length}` : reasonOf(person)}</small></dd>
        </div>
      ))}
    </dl>
  )
}

function Grades({ grades, own }) {
  return (
    <ol className="pn-grades">
      {grades.map(({ grade }, i) => <li key={grade} className={grade === own ? 'is-on' : undefined} aria-current={grade === own || undefined}><b>{grade}</b><small>{rangeOf(grades, i)}</small></li>)}
    </ol>
  )
}

function Provinces({ data, rows }) {
  if (!rows.length) return <p className="pn-hint">Nothing {workOf(data).done} in this period.</p>
  const lines = rows.map(({ name, qty, base }) => ({
    key: name, name, n: qty, of: base ?? qty, more: base === null ? undefined : `of ${fmtCount(base)}`,
    parts: [{ n: qty, tone: TONE.good }, { n: base === null ? 0 : base - qty, tone: TONE.badPale }],
  }))
  return <>{!byPlan(data) && <Legend items={[['Done', TONE.good], ['Not done', TONE.badPale]]} />}<Lines label={provincesTitle(data)} rows={lines} /></>
}

/** One person of a league: the places, the way to the next grade, and every province. */
export default function PersonPage({ read, league, name, params }) {
  const { user } = useAuth(), back = useGoBack('/reports/ranking'), asked = { ...params, group: league.value, person: name }
  const parts = useRead('/kpi/ranking/grade/person', asked)
  const file = { title: name, note: 'The villages behind these figures', name: 'UEP-Ranking.xlsx', path: '/kpi/ranking/grade/person.xlsx', params: asked }
  return (
    <Screen isDeep title={name} head={<BarHead title={name} onBack={back} />} foot={can(user, FEATURE.EXPORTS) && parts.data?.provinces.length > 0 && <ExportButton file={file} />}>
      <Loaded read={read} shape="site">
        {(data) => {
          const rows = data.groups[league.value], person = rows.find((row) => row.name === name)
          if (!person) return <Empty title="Nothing in this period">Choose a longer period.</Empty>
          return (
            <div className="pn-body pn-details" tabIndex={0} role="group" aria-label={name}>
              <section className="pn-card">
                <p className="pn-lead">{league.one}, {workOf(data).label}, {periodText(data)}</p>
                <Standing rows={rows} person={person} />
                {person.grade && <Grades grades={data.limits.grades} own={person.grade} />}
                <p className="pn-hint"><NextGrade data={data} person={person} /></p>
                {hasBasis(person) && <p className="pn-hint"><Basis data={data} person={person} /></p>}
              </section>
              <Loaded read={parts} shape="site">{({ provinces }) => <section className="pn-card"><CardHead title={provincesTitle(data)} /><Provinces data={data} rows={provinces} /></section>}</Loaded>
            </div>
          )
        }}
      </Loaded>
    </Screen>
  )
}
