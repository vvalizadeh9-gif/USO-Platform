import Glyph from '../../components/insights-kit/Glyph'
import { filesText, letterTitle } from './letterModel'

/** Opens an ICT or CRA letter. One without a scan stays quiet. */
export default function LetterButton({ letter, onOpen }) {
  const files = filesText(letter)
  return (
    <button type="button" className={`xp-letter${letter.files.length ? '' : ' is-empty'}`} data-letter={letter.id}
      aria-label={`${letterTitle(letter)}, ${files}`} title={files} onClick={() => onOpen(letter.id)}>
      <Glyph name="letter" size={18} /><span dir="ltr">{letter.number}</span>
    </button>
  )
}
