import { provinceName } from '../../lib/provinceNames'
import { lateText, plural, stageName, stageOf } from '../../pages/explorer/explorerModel'
import { lanes, pathSteps, story } from '../../pages/explorer/journeyModel'
import { filesText, letterFacts, letterTitle } from '../../pages/explorer/letterModel'
import { typeLabel } from '../../pages/explorer/listModel'
import Symbol, { Tile } from '../kit/Symbol'

const MARK = { done: 'good', in_progress: 'now', upcoming: 'none' }

/** The four steps, then ICT and CRA, which answer on their own. */
function Way({ record }) {
  return (
    <>
      <ol className="pn-walk">
        {pathSteps(record.journey.steps).map(({ key, name, icon, state, line, gap }) => (
          <li key={key} className={`is-${MARK[state]}`}><i><Symbol name={icon} size={18} /></i><b>{name}</b><small>{line}{gap && <><br />{gap}</>}</small></li>
        ))}
      </ol>
      <ul className="pn-lanes">
        {lanes(record).map(({ key, name, state, text, blocks }) => (
          <li key={key} className={`is-${MARK[state]}`}>
            <b>{name}</b><span aria-hidden="true">{blocks.map((status, i) => <i key={i} className={`is-${status}`} />)}</span><small>{text}</small>
          </li>
        ))}
      </ul>
    </>
  )
}

function Facts({ general: g }) {
  const facts = [
    ['Province', provinceName(g.province)], ['Site type', typeLabel(g.site_type)], ['Technology', g.requested_technology.join(', ')],
    ['Site contractor', g.site_contractor ?? 'Not assigned'], ['DT contractor', g.dt_contractor ?? 'Not assigned'],
  ]
  return <dl className="pn-facts2">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd dir="auto">{value || '—'}</dd></div>)}</dl>
}

const ANSWER = { approved: { status: 'accepted', tone: 'accepted' }, rejected: { status: 'rejected', tone: 'rejected' }, mixed: { status: 'waiting', tone: 'waiting' } }
function Letters({ letters, onLetter }) {
  return (
    <section className="pn-card">
      <h2>Letters</h2>
      {!letters.length && <p className="pn-lead">No letters yet. They come after the drive test.</p>}
      <ul className="pn-plain">
        {letters.map((letter) => (
          <li key={letter.id}>
            <button type="button" onClick={() => onLetter(letter.id)}>
              <Tile {...ANSWER[letter.result]} />
              <span><b>{letterTitle(letter)}</b><small>{letterFacts(letter)}, {filesText(letter).toLowerCase()}</small></span>
              <Symbol name="chevron" size={16} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function JourneyPart({ record, onLetter }) {
  const stage = stageOf(record.status), late = record.status.late_days
  return (
    <>
      <section className={`pn-card pn-state${stage === 'done' ? ' is-good' : late ? ' is-bad' : ''}`}>
        <h2>{stageName(stage)}{late ? `, ${lateText(late)}` : ''}</h2>
        <p>{story(record)}, {plural(record.villages.length, 'target village')}</p>
        <Way record={record} />
      </section>
      <section className="pn-card"><Facts general={record.general} /></section>
      <Letters letters={record.letters} onLetter={onLetter} />
    </>
  )
}
