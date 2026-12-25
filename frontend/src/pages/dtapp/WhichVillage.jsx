import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import Glyph from '../../components/insights-kit/Glyph'
import { useDialogFocus } from '../../components/useDialogFocus'
import '../../styles/work-kit.css'

/**
 * A report whose file name has no village ID, such as the site's own code: the
 * contractor says which village it is for, and it uploads. The server still
 * refuses the report of another village.
 *
 * @param {{ file: File, villages: { id: number, code?: string, name?: string }[],
 *   hasReport: (id: number) => boolean, onPick: (id: number) => void, onSkip: () => void }} props
 */
export default function WhichVillage({ file, villages, hasReport, onPick, onSkip }) {
  const id = useId()
  const panelRef = useRef(null)
  useDialogFocus(true, panelRef, onSkip)
  return createPortal(
    <div className="wk-ask-root">
      <div className="wk-scrim" onClick={onSkip} />
      <div ref={panelRef} className="wk-ask" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
        <h2 id={`${id}-title`}>Which village is this report for?</h2>
        <p id={`${id}-text`}><bdi>{file.name}</bdi> has no village ID in its name.</p>
        <ul className="dta-which" aria-label="Villages">
          {villages.map((village) => (
            <li key={village.id}>
              <button type="button" onClick={() => onPick(village.id)}>
                <b><bdi>{village.name || `Village ${village.code}`}</bdi></b>
                {village.code && <small>{village.code}</small>}
                {hasReport(village.id) && <em><Glyph name="tick" size={16} />Has a report</em>}
              </button>
            </li>
          ))}
        </ul>
        <div><button type="button" className="ik-second-button" onClick={onSkip}>Skip this file</button></div>
      </div>
    </div>,
    document.body,
  )
}
