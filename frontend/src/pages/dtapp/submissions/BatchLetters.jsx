import { shamsiDay } from '../../../lib/shamsi'
import Glyph from '../../../components/insights-kit/Glyph'
import { useSaveFile } from '../useSaveFile'
import { letterFileUrl } from './api'
import { LETTERS } from './format'

function Letter({ name, kind, letter, canAct, onOpen }) {
  const save = useSaveFile()
  const isThere = Boolean(letter.date)
  const words = [letter.no, shamsiDay(letter.date)].filter(Boolean).join(', ')
  return (
    <div>
      <dt>{name}</dt>
      <dd>{isThere ? <bdi title={words}>{words}</bdi> : canAct
        ? <button type="button" className="wk-link" aria-label={`Add letter, ${name}`} onClick={() => onOpen(kind)}>Add letter</button>
        : <span className="dta-quiet">Not added</span>}</dd>
      {isThere && (canAct || letter.file_id) && (
        <dd>
          <button type="button" className="wk-link" aria-label={`${letter.file_id ? 'Letter PDF' : 'Add PDF'}, ${name}`}
            onClick={() => (canAct ? onOpen(kind) : save(letterFileUrl(letter.file_id), 'letter.pdf'))}>
            <Glyph name={letter.file_id ? 'file' : 'plus'} size={16} />{letter.file_id ? 'Letter PDF' : 'Add PDF'}
          </button>
        </dd>
      )}
    </div>
  )
}

/** The three letters of a sent batch: number, day and PDF. */
export default function BatchLetters({ letters, canAct, onOpen }) {
  return (
    <dl className="dta-facts is-three">
      {LETTERS.map(({ kind, name }) => <Letter key={kind} kind={kind} name={name} letter={letters[kind] ?? {}} canAct={canAct} onOpen={onOpen} />)}
    </dl>
  )
}
