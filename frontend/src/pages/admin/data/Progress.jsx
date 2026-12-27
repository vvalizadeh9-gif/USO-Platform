import Glyph from '../../../components/insights-kit/Glyph'
import { Go, Quiet } from '../kit/parts'
import { clockText, percentOf, sizeText } from './intake'

const TITLES = {
  read: ['Reading the file', 'Finding out what kind it is'],
  compare: ['Comparing it with UEP', 'Every row against what UEP has'],
  save: ['Bringing it in', 'Keep this page open'],
}

const WAVE = 'M0 16C100 0 200 0 300 16S500 32 600 16 800 0 900 16s200 16 300 0V44H0Z'

/** The yellow that rises as the file goes up; `--up-sent` is how far, 0 to 1. */
const Water = () => (
  <div className="up-art" aria-hidden="true">
    {['is-pale', ''].map((layer) => (
      <i key={layer} className={`up-water ${layer}`}><svg viewBox="0 0 1200 42" preserveAspectRatio="none"><path d={WAVE} /></svg></i>
    ))}
  </div>
)

/** The file that is on its way. */
function FileChip({ file, arrived }) {
  return (
    <div className="up-file">
      <span className="up-xlsx" aria-hidden="true">XLSX</span>
      <span><b>{file.name}</b><small>{arrived ? `${sizeText(file.size)} arrived` : `${sizeText(file.size)}, on its way`}</small></span>
    </div>
  )
}

function Meter({ phase, file, sent, left, waited }) {
  if (phase !== 'send') {
    const [title, line] = TITLES[phase]
    return <div className="up-centre"><b className="up-big" aria-hidden="true">{clockText(waited)}</b><h2>{title}</h2><p>{line}</p></div>
  }
  return (
    <div className="up-centre">
      <b className="up-big" aria-hidden="true">{percentOf(sent)}<small>%</small></b>
      <h2>Sending the file</h2>
      <p>{sizeText(sent * file.size)} of {sizeText(file.size)}{left ? ` · ${left} s left` : ''}</p>
    </div>
  )
}

/** The wait: how much of the file has gone, then how long the server has had. */
export function Waiting({ intake }) {
  const { phase, file, sent } = intake
  return (
    <div className="up-stage" style={{ '--up-sent': phase === 'send' ? sent : 1 }}>
      <Water />
      <div className="up-card">
        <FileChip file={file} arrived={phase !== 'send'} />
        <Meter {...intake} />
        {phase !== 'save' && <Quiet onClick={intake.clear}>Cancel</Quiet>}
      </div>
    </div>
  )
}

/** It is in. `result`: `{ title, facts: [[number, words]] }`. */
export function Done({ intake, onSeeHistory }) {
  const { file, result, clear } = intake
  return (
    <div className="up-stage is-full" style={{ '--up-sent': 1 }}>
      <Water />
      <div className="up-card">
        <FileChip file={file} arrived />
        <div className="up-centre" role="status">
          <span className="up-tick"><Glyph name="tick" size={36} /></span>
          <h2>{result?.title ?? 'The file is in'}</h2>
          {result?.facts && <dl className="up-facts">{result.facts.map(([n, words]) => <div key={words}><dd>{n.toLocaleString('en-US')}</dd><dt>{words}</dt></div>)}</dl>}
        </div>
        <div className="adm-acts"><Go onClick={clear}>Done</Go><Quiet onClick={() => { clear(); onSeeHistory() }}>See history</Quiet></div>
      </div>
    </div>
  )
}
