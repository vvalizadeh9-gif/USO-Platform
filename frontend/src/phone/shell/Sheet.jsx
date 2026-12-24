import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../../components/useDialogFocus'
import { useFrame } from './frame'
import { focusOpener, useLayers } from './history'

/** Rises over the page and holds the focus. Back, Escape, the grip and a press
 * beside it close it; its entry in the history goes with it.
 * @param {{ title: string, note?: string, children: React.ReactNode }} props */
export default function Sheet({ title, note, children }) {
  const { close } = useLayers(), { sheets } = useFrame()
  const panel = useRef(null)
  useEffect(() => focusOpener, [])
  useDialogFocus(Boolean(sheets), panel, close)
  return sheets && createPortal(
    <>
      <div className="pn-shade" onClick={close} aria-hidden="true" />
      <section ref={panel} className="pn-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <button type="button" className="pn-grab" onClick={close} aria-label="Close" />
        <h2 dir="auto">{title}</h2>
        {note && <p className="pn-lead">{note}</p>}
        {children}
      </section>
    </>,
    sheets,
  )
}
