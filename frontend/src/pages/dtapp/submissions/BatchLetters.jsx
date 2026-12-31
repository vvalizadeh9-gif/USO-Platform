import LetterPath from '../../../components/letter-path/LetterPath'
import { LETTERS, letterDay, nextLetter } from '../../../components/letter-path/letterPath'
import Glyph from '../../../components/insights-kit/Glyph'
import { useSaveFile } from '../useSaveFile'
import { letterFileUrl } from './api'

function Letter({ name, kind, letters, step, isNext, canAct, onOpen }) {
  const save = useSaveFile()
  const letter = letters[kind] ?? {}
  const isThere = Boolean(letter.no || letter.date)
  const words = [letter.no, letter.date && letterDay(letters, kind)].filter(Boolean).join(', ')
  return (
    <li>
      <h3>{step}. {name}</h3>
      <p>
        {isThere && <bdi title={words}>{words}</bdi>}
        {letter.file_id && <button type="button" className="wk-link" aria-label={`Open PDF, ${name}`} onClick={() => save(letterFileUrl(letter.file_id), 'letter.pdf')}><Glyph name="file" size={16} />PDF</button>}
        {isThere && !letter.file_id && !canAct && 'No PDF'}
        {canAct && (isThere || letter.file_id
          ? <button type="button" className="wk-link" aria-label={`Edit letter, ${name}`} onClick={() => onOpen(kind)}>{letter.file_id && isThere ? 'Edit' : isThere ? 'Add PDF' : 'Add number'}</button>
          : <button type="button" className={isNext ? 'ik-main-button' : 'ik-second-button'} aria-label={`Add letter, ${name}`} onClick={() => onOpen(kind)}>Add letter</button>)}
        {!isThere && !letter.file_id && !canAct && 'Not added'}
      </p>
    </li>
  )
}

/** The first letter still to fill: also the MTN one of a batch that went without it. */
const toFill = (letters) => (letters.mtn?.date ? nextLetter(letters) : 'mtn')

/** The three letters of a sent batch: the way they go, and the number, day and
 * PDF of each. */
export default function BatchLetters({ letters, canAct, onOpen }) {
  const next = toFill(letters)
  return (
    <section className="lp-box" aria-label="Letters">
      <LetterPath letters={letters} />
      <ol className="lp-letters">
        {LETTERS.map(({ kind, name }, i) => <Letter key={kind} step={i + 1} kind={kind} name={name} letters={letters} isNext={next === kind} canAct={canAct} onOpen={onOpen} />)}
      </ol>
    </section>
  )
}
