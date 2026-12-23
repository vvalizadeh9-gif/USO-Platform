import { useMemo, useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { MEASURES, beforeText, captionOf, curveOf, linesOf, moveOf, spokenOf, valueText } from './model'
import { useSlide } from './useSlide'

/**
 * One league, its three rankings side by side, and one line per person
 * through them. Names stand on the left by quantity and on the right by
 * grade. Only the left names are buttons for the keyboard and for a screen
 * reader; the rest says the same again, for the eye and the mouse.
 *
 * @param {{ data: object, rows: object[], label: string, onOpen: (name: string) => void, onHelp: () => void }} props
 */
export default function RankingLines({ data, rows, label, onOpen, onHelp }) {
  const boxRef = useRef(null)
  const people = useMemo(() => linesOf(rows), [rows])
  const byGrade = useMemo(() => [...people].sort((a, b) => a.at[2] - b.at[2]), [people])
  const [pointed, setPointed] = useState(null)
  const lit = people.some((p) => p.name === pointed) ? pointed : byGrade[0].name
  useSlide(boxRef, byGrade)

  const state = (person) => (person.name === lit ? ' is-lit' : '')
  const point = (person) => ({ onMouseEnter: () => setPointed(person.name), onClick: () => onOpen(person.name) })
  return (
    <section className="rank-sheet" aria-label={`${label}, three rankings`} style={{ '--n': people.length }}>
      <div ref={boxRef} className="rank-scroll">
        <Titles data={data} onHelp={onHelp} />
        <div className="rank-rows">
          <ol className="rank-names">
            {people.map((p) => (
              <li key={p.name} data-slide={`left ${p.name}`}>
                <button type="button" className={`rank-name${state(p)}`} onFocus={() => setPointed(p.name)} {...point(p)}>
                  <span className="rank-place">{p.places.qty}</span>
                  <span className="rank-who" dir="auto" title={p.name}>{p.name}</span>
                  <span className="sr-only">{spokenOf(p, data)} Open details</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="rank-weave" aria-hidden="true">
            <div className="rank-pillars">{MEASURES.map(({ key }) => <i key={key} />)}</div>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              {people.map((p) => <Line key={p.name} d={curveOf(p.at, people.length)} className={state(p)} {...point(p)} />)}
            </svg>
            {people.map((p) => <Values key={p.name} person={p} count={people.length} className={`${state(p)}${p.at[2] === 0 && !p.reason ? ' is-winner' : ''}`} />)}
          </div>
          <ol className="rank-names" aria-hidden="true">
            {byGrade.map((p) => (
              <li key={p.name} data-slide={`right ${p.name}`}>
                <div className={`rank-name${state(p)}`} {...point(p)}>
                  <span className="rank-place">{p.places.grade ?? '–'}</span>
                  <span className="rank-who" dir="auto" title={p.name}>{p.name}</span>
                  <Move move={moveOf(p, data)} />
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

function Titles({ data, onHelp }) {
  const before = beforeText(data)
  return (
    <div className="rank-titles">
      <span />
      <div className="rank-weave">
        {MEASURES.map(({ key, name }) => (
          <div key={key}>
            <h2>{name}</h2>
            <p>{captionOf(data, key)}</p>
            {key === 'grade' && (
              <button type="button" className="ik-icon-button rank-help" aria-label="How the grade works" title="How the grade works" onClick={onHelp}>
                <Glyph name="info" />
              </button>
            )}
          </div>
        ))}
      </div>
      {before ? <p className="rank-change">Place by grade, compared <span>with {before}</span></p> : <span />}
    </div>
  )
}

/** The line, and a wide unseen one that is easier to point at. */
function Line({ d, className, ...pointer }) {
  return (
    <g className={`rank-line${className}`} {...pointer}>
      <path className="rank-hit" d={d} />
      <path d={d} />
    </g>
  )
}

function Values({ person, count, className }) {
  return (
    <div className={`rank-values${className}`}>
      {MEASURES.map(({ key }, i) => (
        <span key={key} className={`${person.at[i] === 0 ? 'is-best' : ''}${key !== 'qty' && person.reason ? ' is-none' : ''}`.trim()}
          style={{ left: `${i * 50}%`, top: `${((person.at[i] + 0.5) / count) * 100}%` }}>
          {valueText(person, key)}
        </span>
      ))}
    </div>
  )
}

function Move({ move }) {
  if (!move) return null
  return (
    <em className={`is-${move.tone}`} title={move.why}>
      {move.tone !== 'same' && <Glyph name="chevron" size={14} />}{move.text}
    </em>
  )
}
