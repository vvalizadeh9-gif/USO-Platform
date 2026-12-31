import { LETTERS, hasGone, letterDay } from '../../components/letter-path/letterPath'
import Glyph from '../../components/insights-kit/Glyph'
import { letterFileUrl } from '../dtapp/submissions/api'
import { useSaveFile } from '../dtapp/useSaveFile'

function Letter({ letters, kind, name }) {
  const save = useSaveFile()
  const { no, file_id: file } = letters[kind] ?? {}
  return (
    <li>
      <h4>{name}</h4>
      {hasGone(letters, kind) ? (
        <dl>
          <div><dt>Number</dt><dd>{no ? <bdi>{no}</bdi> : 'Not added yet'}</dd></div>
          <div><dt>Date</dt><dd>{letterDay(letters, kind)}</dd></div>
        </dl>
      ) : <p>Not written yet</p>}
      {file && <button type="button" className="ik-second-button" aria-label={`Open PDF, ${name}`} onClick={() => save(letterFileUrl(file), 'letter.pdf')}><Glyph name="file" size={16} />Open PDF</button>}
    </li>
  )
}

/** The three letters of every batch the site's villages went in, the newest first. */
export default function SsvLetters({ sends }) {
  if (!sends.length) return <p>This site is not sent to ICT yet.</p>
  return [...sends].reverse().map((send) => (
    <section key={send.batch_number ?? 'outside'} className="xf-letters">
      <h3>{send.outside_uep ? 'Sent outside UEP' : `Batch ${send.batch_number}`}</h3>
      <ol>{LETTERS.map((letter) => <Letter key={letter.kind} letters={{ ...send, sent_on: send.sent_at }} {...letter} />)}</ol>
    </section>
  ))
}
