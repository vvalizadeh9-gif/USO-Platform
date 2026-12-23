import Glyph from '../insights-kit/Glyph'
import DrawnTick from './DrawnTick'
import '../../styles/work-kit.css'

/** A short message in the empty middle of the top bar, so it never covers a
 * button. With `onUndo`, the change can be taken back while its line runs out. */
export default function WorkToast({ children, tone = 'good', onUndo, busy = false, holdMs = 6000 }) {
  return (
    <div className={`wk-toast is-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      {tone === 'bad' ? <Glyph name="warning" /> : <DrawnTick />}
      <span>{children}</span>
      {onUndo && (
        <>
          <button type="button" onClick={onUndo} disabled={busy}><Glyph name="undo" size={18} />Undo</button>
          <i style={{ animationDuration: `${holdMs}ms` }} aria-hidden="true" />
        </>
      )}
    </div>
  )
}
