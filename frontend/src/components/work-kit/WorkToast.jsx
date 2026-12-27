import { createPortal } from 'react-dom'
import Glyph from '../insights-kit/Glyph'
import DrawnTick from './DrawnTick'
import '../../styles/work-toast.css'

/** UEP's one short message (UEP-97): always at the foot of the page, in the
 * middle, where no page has a button. With `onUndo`, the change can be taken
 * back while its line runs out. */
export default function WorkToast({ children, tone = 'good', onUndo, busy = false, holdMs = 6000 }) {
  return createPortal(
    <div className={`wk-toast is-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      {tone === 'bad' ? <Glyph name="warning" /> : <DrawnTick />}
      <span>{children}</span>
      {onUndo && (
        <>
          <button type="button" onClick={onUndo} disabled={busy}><Glyph name="undo" size={14} />Undo</button>
          <i style={{ animationDuration: `${holdMs}ms` }} aria-hidden="true" />
        </>
      )}
    </div>,
    document.body,
  )
}
