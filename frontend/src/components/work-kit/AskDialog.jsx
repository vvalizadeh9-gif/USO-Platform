import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../useDialogFocus'
import '../../styles/work-kit.css'

/** A question before a step, over the page. Escape and the scrim go back. */
export default function AskDialog({ title, text, yes, no = 'Go back', onYes, onNo }) {
  const id = useId()
  const panelRef = useRef(null)
  useDialogFocus(true, panelRef, onNo)
  return createPortal(
    <div className="wk-ask-root">
      <div className="wk-scrim" onClick={onNo} />
      <div ref={panelRef} className="wk-ask" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-text`}>{text}</p>
        <div>
          <button type="button" className="ik-second-button" onClick={onNo}>{no}</button>
          <button type="button" className="ik-main-button" onClick={onYes}>{yes}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
