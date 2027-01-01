import { useMemo, useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { fmtCount } from '../../../components/insights-kit/format'
import {
  LEAGUES, WORKS, byPlace, byPlan, closestOf, gradeCounts, moveOf, nextText, rangeOf, sinceText, spokenOf, totalsOf, workOf,
} from './model'
import { useSlide } from './useSlide'

const SORTS = [{ key: 'grade', name: 'Share' }, { key: 'qty', name: 'Quantity' }]
const gradeClass = (grade) => `rk-${grade ?? 'none'}`

/**
 * One league for one kind of work: the totals, how many people have each
 * grade, and a line per person. The share gives the grade and the place.
 *
 * @param {{ data: object, rows: object[], league: object, onLeague: (value: string) => void,
 *   onOpen: (name: string) => void, onHelp: () => void }} props
 */
export default function RankingBoard({ data, rows, league, onLeague, onOpen, onHelp }) {
  const [sort, setSort] = useState('grade')
  return (
    <>
      <div className="rk-tops">
        <AllCard data={data} />
        <GradesCard rows={rows} grades={data.limits.grades} league={league} onHelp={onHelp} />
      </div>
      <section className="ik-card rk-card" aria-label={league.label}>
        <header>
          <WordSwitch small label="League" options={LEAGUES} value={league.value} onChange={onLeague} />
          <Says data={data} rows={rows} onOpen={onOpen} />
        </header>
        <League data={data} rows={rows} sort={sort} onSort={setSort} onOpen={onOpen} />
      </section>
    </>
  )
}

/** What was asked for and what is done, of all contractors together. */
function AllCard({ data }) {
  const { base, qty, share } = totalsOf(data.groups.contractor)
  const { unit, done } = workOf(data)
  const asked = byPlan(data)
    ? { name: data.is_open ? 'Planned by today' : 'Planned', of: 'of the plan' }
    : data.work === 'dt' ? { name: 'Assigned and due', of: 'of assigned' } : { name: 'Drive-tested', of: 'of drive-tested' }
  return (
    <section className="ik-card rk-all" aria-label="All together">
      <dl>
        <div><dt><i className="rk-rest" />{asked.name}</dt><dd><b>{base ? fmtCount(base) : '–'}</b> {unit}s</dd></div>
        <div><dt><i className="rk-A" />{done === 'tested' ? 'Drive-tested' : 'Approved'}</dt><dd><b>{fmtCount(qty)}</b> {unit}s{share !== null && <strong>{share}%<small> {asked.of}</small></strong>}</dd></div>
      </dl>
      <div className="rk-parts" aria-hidden="true">
        <i className="rk-A" style={{ flexGrow: Math.min(share ?? 0, 100) }} /><i className="rk-rest" style={{ flexGrow: 100 - Math.min(share ?? 0, 100) }} />
      </div>
    </section>
  )
}

function GradesCard({ rows, grades, league, onHelp }) {
  const { counts, none } = gradeCounts(rows, grades)
  return (
    <section className="ik-card rk-grades" aria-label="Grades">
      <dl>
        {counts.map(({ grade, count }, i) => (
          <div key={grade}><dt><i className={gradeClass(grade)} />Grade {grade}</dt><dd><b>{count}</b> of {rows.length}</dd><dd>{rangeOf(grades, i)}</dd></div>
        ))}
      </dl>
      <div className="rk-parts" aria-hidden="true">
        {counts.map(({ grade, count }) => <i key={grade} className={gradeClass(grade)} style={{ flexGrow: count }} />)}
        <i className="rk-none" style={{ flexGrow: none }} />
      </div>
      <button type="button" className="ik-icon-button rk-help" aria-label="How the grade works" onClick={onHelp}
        title={`How the grade works${none ? `. ${none} ${none === 1 ? league.one.toLowerCase() : league.label.toLowerCase()} without a grade` : ''}`}><Glyph name="info" /></button>
    </section>
  )
}

/** The one sentence worth saying, and what the change is measured against. */
function Says({ data, rows, onOpen }) {
  const near = closestOf(rows)
  const since = sinceText(data)
  return (
    <div className="rk-says">
      {near && <p>Closest to the next grade: <button type="button" onClick={() => onOpen(near.name)}>{near.name}</button>, {nextText(near)}</p>}
      {since && <p>Change: place {data.is_open ? 'today' : 'then'} against {since}{data.span !== 'month' && data.is_open && ', the end of last month'}</p>}
    </div>
  )
}

function League({ data, rows, sort, onSort, onOpen }) {
  const boxRef = useRef(null)
  const people = useMemo(() => byPlace(rows, sort), [rows, sort])
  useSlide(boxRef, people)
  const { grades } = data.limits
  const since = sinceText(data)
  const ends = grades.map(({ from }, i) => [from, i ? grades[i - 1].from : 100])
  return (
    <div ref={boxRef} className="rk-scroll" tabIndex={0} role="group" aria-label="Places, scrolls">
      <div className="rk-row is-head">
        <span /><span>Name</span><span className="rk-end">{since && `Since ${since}`}</span><span>Grade</span>
        <span className="rk-scale" aria-hidden="true">{grades.map(({ grade }, i) => <em key={grade} style={{ left: `${(ends[i][0] + ends[i][1]) / 2}%` }}>{grade}</em>)}</span>
        {SORTS.map(({ key, name }) => (
          <span key={key} className="rk-end"><button type="button" aria-pressed={sort === key} aria-label={`Order by ${name.toLowerCase()}`} onClick={() => onSort(key)}>{name}</button></span>
        ))}
        <span className="rk-end">To the next grade</span>
        <span className="rk-four">{WORKS.map(({ value, short }) => <em key={value}>{short}</em>)}</span>
      </div>
      <ol style={{ '--n': people.length }}>
        {people.map((row) => <Person key={row.name} row={row} data={data} sort={sort} onOpen={onOpen} />)}
      </ol>
    </div>
  )
}

/** The name is the one button; it covers the whole row for the mouse. */
function Person({ row, data, sort, onOpen }) {
  const { limits: { grades }, work } = data
  return (
    <li className="rk-row" data-slide={row.name}>
      <span className="rk-place">{row.places[sort] ?? '–'}</span>
      <button type="button" className="rk-name" onClick={() => onOpen(row.name)}>
        <span dir="auto" title={row.name}>{row.name}</span><span className="sr-only">{spokenOf(row, data)} Open details</span>
      </button>
      <Move row={row} data={data} />
      <span aria-hidden="true"><b className={`rk-grade ${gradeClass(row.grade)}`}>{row.grade ?? '–'}</b></span>
      <u className={gradeClass(row.grade)} aria-hidden="true">
        <i style={{ '--p': Math.min(row.pct ?? 0, 100) / 100 }} />
        {grades.slice(0, -1).map(({ from }) => <s key={from} style={{ left: `${from}%` }} />)}
      </u>
      <strong aria-hidden="true">{row.pct === null ? '–' : `${row.pct}%`}</strong>
      <span className="rk-end" aria-hidden="true"><b>{fmtCount(row.qty)}</b>{row.base !== null && ` of ${fmtCount(row.base)}`}</span>
      <span className="rk-end">{nextText(row)}</span>
      <span className="rk-four">
        {WORKS.map(({ value, label }) => {
          const grade = row.grades[value]
          const says = `${label}: ${grade ? `grade ${grade}` : 'no grade'}`
          return <b key={value} className={`${gradeClass(grade)}${value === work ? ' is-now' : ''}`} title={says}><span aria-hidden="true">{grade ?? '–'}</span><span className="sr-only">{says}</span></b>
        })}
      </span>
    </li>
  )
}

/** Places up or down since the month before, with the place of then. */
function Move({ row, data }) {
  const move = moveOf(row, data)
  if (!move) return <span />
  const { grade, grade_before: before } = row.places
  return (
    <span className={`rk-move rk-end is-${move.tone}`} title={move.why}>
      {move.tone === 'same' ? move.text : <><Glyph name="chevron" size={13} /><b>{Math.abs(before - grade)}</b> was {before}</>}
    </span>
  )
}
