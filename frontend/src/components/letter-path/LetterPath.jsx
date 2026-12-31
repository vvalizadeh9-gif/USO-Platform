import Glyph from '../insights-kit/Glyph'
import { LETTERS, hasGone, letterWords, lettersGone, nextLetter } from './letterPath'
import '../../styles/letter-path.css'

const Place = ({ name, at, on }) => (
  <span className={`lp-place is-${at}${on ? ' is-on' : ''}`}><i>{on && <Glyph name="tick" size={14} />}</i><b>{name}</b></span>
)

const Way = ({ at, step, state, fork }) => (
  <span className={`lp-way is-${at} is-${state}`}>
    {fork && <svg viewBox="0 0 100 80" preserveAspectRatio="none" focusable="false"><path d="M0 40H34C66 40 60 14 100 14M34 40C66 40 60 66 100 66" /></svg>}
    <i>{step}</i>
  </span>
)

/** The three letters as one picture: who wrote to whom, and how far it is.
 * @param {{ letters: object | null }} props */
export default function LetterPath({ letters }) {
  const next = nextLetter(letters)
  const on = (kind) => hasGone(letters, kind)
  const state = (kind) => (on(kind) ? 'gone' : next === kind ? 'next' : 'later')
  return (
    <div className="lp" role="img" aria-label={LETTERS.map(({ kind, name }) => `${name}: ${letterWords(letters, kind)}`).join('. ')}>
      <Place at="mtn" name="MTN" on />
      <Way at="one" step={1} state={state('mtn')} />
      <Place at="hq" name="ICT HQ" on={on('mtn')} />
      <Way at="two" step={2} state={state('ict')} fork />
      <Place at="provinces" name="ICT provinces" on={on('ict')} />
      <Place at="cra" name="CRA HQ" on={on('ict')} />
      <Way at="three" step={3} state={state('cra')} />
      <Place at="regions" name="CRA regions" on={on('cra')} />
    </div>
  )
}

/** Three dots for a row of a list. */
export function LetterDots({ letters }) {
  const gone = lettersGone(letters)
  return (
    <span className="lp-dots" title={`${gone} of 3 letters`}>
      {LETTERS.map(({ kind }) => <i key={kind} className={hasGone(letters, kind) ? 'is-on' : undefined} />)}
      <span className="sr-only">{gone} of 3 letters</span>
    </span>
  )
}
