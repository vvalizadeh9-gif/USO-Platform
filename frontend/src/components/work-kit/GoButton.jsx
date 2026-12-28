import Glyph from '../insights-kit/Glyph'
import DrawnTick from './DrawnTick'

const MARKS = {
  busy: <span className="wk-spin" aria-hidden="true" />,
  done: <DrawnTick size={16} />,
}

/**
 * The one main button of a form. It fills with yellow as the form gets
 * complete, turns ink when everything is there, and ends in a drawn tick.
 *
 * @param {{ label: string, doneLabel?: string, filled?: number, state?: 'idle' | 'busy' | 'done', disabled?: boolean, onClick: () => void }} props
 *   filled: how much of the form is complete, 0 to 1.
 */
export default function GoButton({ label, doneLabel = 'Saved', filled = 1, state = 'idle', disabled, onClick }) {
  const look = state === 'idle' ? (filled < 1 ? 'filling' : 'ready') : state
  const words = { busy: 'Saving', done: doneLabel }[state] ?? label
  return (
    <button type="button" className={`ik-main-button wk-go is-${look}`} style={{ '--filled': filled }} title="Ctrl Enter" disabled={disabled || state !== 'idle'} onClick={onClick}>
      <i className="wk-go-fill" aria-hidden="true" />
      <span className="wk-go-words"><span aria-hidden="true">{label}</span><span key={words}>{words}</span></span>
      <span className="wk-go-mark">{MARKS[state] ?? <Glyph name="arrow" size={16} />}</span>
    </button>
  )
}
