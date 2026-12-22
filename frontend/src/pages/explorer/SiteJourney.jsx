import Glyph from '../../components/insights-kit/Glyph'
import { lanes, pathSteps, story } from './journeyModel'
import VillageTable from './VillageTable'

const STATE_CLASS = { done: 'is-did', in_progress: 'is-now', upcoming: '' }

/** One step, and the way to the next one with its days and the signal. */
function Step({ step, index, late }) {
  const isLate = late && step.state === 'in_progress'
  return (
    <li className={`${STATE_CLASS[step.state]}${isLate ? ' is-late' : ''}`} style={{ '--at': index }}>
      <i><Glyph name={step.icon} /></i>
      <span><b>{step.name}</b><small>{step.line}</small></span>
      <u>{step.state === 'done' && <s aria-hidden="true" />}{step.gap && <em>{step.gap}</em>}</u>
    </li>
  )
}

const FORK = ['M0 42C26 42 14 18 40 18', 'M0 42C26 42 14 66 40 66']

/** After the drive test the path splits: ICT and CRA answer on their own. */
const Fork = () => (
  <svg className="xp-fork" viewBox="0 0 40 84" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {FORK.map((d) => <g key={d}><path d={d} /><path className="xp-run" pathLength="100" d={d} /></g>)}
  </svg>
)

function Lane({ lane }) {
  return (
    <div className={`xp-lane ${STATE_CLASS[lane.state]}`.trim()} role="listitem" data-lane={lane.key}>
      <i><Glyph name={lane.state === 'done' ? 'tick' : 'letter'} size={18} /></i>
      <b>{lane.name}</b><span>{lane.text}</span>
      <u aria-hidden="true">{lane.blocks.map((status, i) => <i key={i} className={`is-${status}`} />)}</u>
    </div>
  )
}

/** The journey in one card: the sentence, the path with its two lines, and
 * after the drive test the answers by village. */
export default function SiteJourney({ record, lit, onLetter, onHistory }) {
  const { acceptance_started: started, status, journey, villages } = record
  const late = status.late_days > 0
  return (
    <section className={`ik-card xp-journey${started ? ' is-tested' : ''}`} aria-labelledby="xp-journey">
      <header>
        <h2 id="xp-journey">Journey</h2>
        <p className={late ? 'is-late' : undefined}>{story(record)}</p>
      </header>
      <div className="xp-path">
        <ol className="xp-steps">
          {pathSteps(journey.steps).map((step, i) => <Step key={step.key} step={step} index={i} late={late} />)}
        </ol>
        <Fork />
        <div className="xp-lanes" role="list" aria-label="ICT and CRA">
          {lanes(record).map((lane) => <Lane key={lane.key} lane={lane} />)}
        </div>
      </div>
      {started && villages.length > 0 && (
        <VillageTable villages={villages} letters={record.letters} lit={lit} onLetter={onLetter} onHistory={onHistory} />
      )}
    </section>
  )
}
