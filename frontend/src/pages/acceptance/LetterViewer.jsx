import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Glyph from '../../components/insights-kit/Glyph'
import GlidingTabs from '../../components/work-kit/GlidingTabs'
import { useDialogFocus } from '../../components/useDialogFocus'
import { LetterNo } from './AcceptanceBits'
import LetterFile from './LetterFile'
import { downloadEvidence } from './api'
import { fileTabs, filesOf, isSheet } from './letterFileModel'
import { shamsiDay } from '../../lib/shamsi'

const ZOOMS = [100, 125, 150, 200]
const START = { file: null, page: 1, zoom: 0 }

function Tool({ icon, name, ...button }) {
  return <button type="button" className="ik-icon-button" aria-label={name} title={name} {...button}><Glyph name={icon} /></button>
}

function ViewTools({ file, view, onView }) {
  if (!file || isSheet(file)) return null
  const isPdf = file.viewer === 'pdf'
  if (!isPdf && file.viewer !== 'image') return null
  return (
    <>
      {isPdf && (
        <>
          <Tool icon="left" name="Previous page" disabled={view.page <= 1} onClick={() => onView({ page: view.page - 1 })} />
          <span className="wk-place">Page {view.page}</span>
          <Tool icon="right" name="Next page" onClick={() => onView({ page: view.page + 1 })} />
        </>
      )}
      <Tool icon="zoom-out" name="Smaller" disabled={view.zoom === 0} onClick={() => onView({ zoom: view.zoom - 1 })} />
      <Tool icon="zoom-in" name="Larger" disabled={view.zoom === ZOOMS.length - 1} onClick={() => onView({ zoom: view.zoom + 1 })} />
    </>
  )
}

function Viewer({ letter, code, files, view, onView, head }) {
  const file = files.find((f) => f.id === view.file) ?? files[0]
  return (
    <>
      <header className="wk-head">
        <h2>Letter <LetterNo no={letter.number} /></h2>
        <Tool icon="download" name="Download" disabled={!file} onClick={() => downloadEvidence(file).catch(() => {})} />
        {head}
        <p>{[letter.contractor, shamsiDay(letter.date)].filter(Boolean).join(', ')}</p>
      </header>
      <div className="av-viewer-bar">
        {files.length > 0 && (
          <GlidingTabs look="card" label="Files" value={String(file.id)} options={fileTabs(files)} onChange={(id) => onView({ ...START, file: Number(id) })} />
        )}
        <span className="ik-spacer" />
        <ViewTools file={file} view={view} onView={onView} />
      </div>
      <div className="av-viewer-file" key={`${letter.number}:${file?.id}`}>
        <LetterFile file={file} letter={letter} page={view.page} zoom={ZOOMS[view.zoom]} code={code} />
      </div>
    </>
  )
}

function FullScreen({ onClose, label, children }) {
  const ref = useRef(null)
  useDialogFocus(true, ref, onClose)
  return createPortal(
    <div className="ik-page av-full-root">
      <div className="wk-scrim" onClick={onClose} />
      <section ref={ref} className="ik-card wk-card av-viewer" role="dialog" aria-modal="true" aria-label={label}>{children}</section>
    </div>,
    document.body,
  )
}

/**
 * A letter with its files (UEP-82): the scan, the Excel file with the
 * village's row marked, or the email, also on the full screen.
 * @param {{ letter: { number: string, date?: string, date_shamsi?: string, contractor?: string, evidence: object[] },
 *   code?: string, onClose?: () => void }} props
 *   onClose: the letter stands over a list, so it can be closed.
 */
export default function LetterViewer({ letter, code, onClose }) {
  const [view, setView] = useState(START)
  const [full, setFull] = useState(false)
  const closeRef = useRef(null)
  useEffect(() => { setView(START) }, [letter.number])
  useEffect(() => { closeRef.current?.focus() }, [])
  const shared = { letter, code, files: filesOf(letter), view, onView: (patch) => setView((old) => ({ ...old, ...patch })) }
  const label = `Letter ${letter.number}`
  return (
    <>
      <section className="ik-card wk-card av-viewer" aria-label={label}>
        <Viewer {...shared} head={(
          <>
            <Tool icon="full-screen" name="Full screen" disabled={!shared.files.length} onClick={() => setFull(true)} />
            {onClose && <button type="button" ref={closeRef} className="ik-icon-button" aria-label="Close the letter" title="Close the letter" onClick={onClose}><Glyph name="close" /></button>}
          </>
        )} />
      </section>
      {full && (
        <FullScreen label={`${label}, full screen`} onClose={() => setFull(false)}>
          <Viewer {...shared} head={<Tool icon="close" name="Close the full screen" onClick={() => setFull(false)} />} />
        </FullScreen>
      )}
    </>
  )
}
