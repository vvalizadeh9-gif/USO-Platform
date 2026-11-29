// ICT / CRA validation's letter viewer (UEP-32 §4.4): the letter on the
// right, its scan fitted to the width, and the Excel attachment as a
// read-only grid with the focused village's row highlighted. Full screen
// covers the work area; Esc closes it and focus returns to the button.
import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { detailMessage } from '../../lib/apiError'
import { toPersianDigits } from '../../lib/persianDigits'
import { downloadEvidence, evidenceUrl, fetchSheet } from './api'
import { EmailView, ImageView, PdfView } from './EvidenceViewer'
import { matchRow } from './villageModel'

const ZOOMS = ['fit', 125, 150, 200]

function SheetGrid({ file, villageCode }) {
  const [sheet, setSheet] = useState(null)
  const [error, setError] = useState(null)
  const hit = useRef(null)
  useEffect(() => {
    let live = true
    setSheet(null)
    setError(null)
    fetchSheet(file.id)
      .then((data) => { if (live) setSheet(data) })
      .catch((err) => { if (live) setError(detailMessage(err, 'The workbook could not be read')) })
    return () => { live = false }
  }, [file.id])
  const row = matchRow(sheet, villageCode)
  useEffect(() => { hit.current?.scrollIntoView?.({ block: 'nearest' }) }, [row])

  if (error) return <div className="ev-state" role="alert"><Icon name="warning--alt" size={20} /><span>{error}</span></div>
  if (!sheet) return <div className="ev-state" aria-busy="true">Loading the sheet…</div>
  return (
    <div className="vx-sheet" tabIndex={0} aria-label={`Sheet ${sheet.sheet}`}>
      <table className="vx-sheet-table">
        <thead>
          <tr><th scope="col" aria-label="Row" />{sheet.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
        </thead>
        <tbody>
          {sheet.rows.map((cells, i) => (
            <tr key={i} ref={i === row ? hit : undefined} className={i === row ? 'is-hit' : undefined}>
              <th scope="row">{i + 1}</th>
              {cells.map((c, j) => <td key={sheet.columns[j]} dir="auto">{c ?? ''}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {sheet.truncated && <p className="vx-sheet-more">First 1,000 rows and 26 columns</p>}
    </div>
  )
}

function FileBody({ file, letter, page, zoom, villageCode }) {
  const title = `${letter.number} · ${file.filename}`
  if (file.kind === 'attachment') return <SheetGrid file={file} villageCode={villageCode} />
  if (file.viewer === 'pdf') return <PdfView src={evidenceUrl(file.id)} page={page} zoom={zoom} title={title} />
  if (file.viewer === 'image') return <ImageView src={evidenceUrl(file.id)} zoom={zoom === 'fit' ? 100 : zoom} alt={title} />
  if (file.viewer === 'email') {
    return <EmailView file={file} letter={{ letter_date: letter.date, letter_date_shamsi: letter.date_shamsi }} />
  }
  return <div className="ev-state"><Icon name="document" size={20} /><span>This file cannot be shown here.</span></div>
}

export default function LetterViewer({ letter, villageCode }) {
  const scan = letter?.evidence.find((e) => e.kind === 'scan')
  const excel = letter?.evidence.find((e) => e.kind === 'attachment')
  const [tab, setTab] = useState('letter')
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState('fit')
  const [full, setFull] = useState(false)
  const fullButton = useRef(null)
  const closeButton = useRef(null)

  useEffect(() => { setTab('letter'); setPage(1); setZoom('fit') }, [letter?.id])
  useEffect(() => {
    if (!full) return undefined
    closeButton.current?.focus()
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setFull(false)
      fullButton.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full])
  const closeFull = () => { setFull(false); fullButton.current?.focus() }

  if (!letter) return <section className="vx-card vx-viewer is-empty" aria-label="Letter" />
  const file = tab === 'excel' && excel ? excel : scan
  const isPdf = file?.viewer === 'pdf' && tab === 'letter'
  const zoomAt = ZOOMS.indexOf(zoom)
  const caption = (
    <p className="vx-viewer-caption">
      Letter <bdi dir="rtl" className="fa">{toPersianDigits(letter.number)}</bdi>
      {letter.contractor && <> · <bdi dir="rtl" className="fa">{letter.contractor}</bdi></>}
      {letter.date_shamsi && <> · <bdi dir="rtl" className="fa">{toPersianDigits(letter.date_shamsi)}</bdi></>}
    </p>
  )

  return (
    <section className="vx-card vx-viewer" aria-label={`Letter ${letter.number}`}>
      <div className="vx-viewer-bar">
        <div className="vx-tabs" role="tablist" aria-label="Letter files">
          <button type="button" role="tab" aria-selected={tab === 'letter'} className="vx-tab" onClick={() => setTab('letter')}>
            <Icon name="document" size={16} />Letter
          </button>
          {excel && (
            <button type="button" role="tab" aria-selected={tab === 'excel'} className="vx-tab" onClick={() => setTab('excel')}>
              <Icon name="data-table" size={16} />Excel
            </button>
          )}
        </div>
        <span className="vx-spacer" />
        {isPdf && (
          <>
            <button type="button" className="vx-icon-btn" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <Icon name="chevron--left" size={16} />
            </button>
            <span className="vx-page">Page {page}</span>
            <button type="button" className="vx-icon-btn" aria-label="Next page" onClick={() => setPage((p) => p + 1)}>
              <Icon name="chevron--right" size={16} />
            </button>
          </>
        )}
        {tab === 'letter' && file && file.viewer !== 'email' && (
          <>
            <button type="button" className="vx-icon-btn" aria-label="Zoom out" disabled={zoomAt <= 0} onClick={() => setZoom(ZOOMS[zoomAt - 1])}>
              <Icon name="zoom--out" size={16} />
            </button>
            <button type="button" className="vx-icon-btn" aria-label="Zoom in" disabled={zoomAt >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[zoomAt + 1])}>
              <Icon name="zoom--in" size={16} />
            </button>
          </>
        )}
        <button type="button" ref={fullButton} className="vx-icon-btn" aria-label="Full screen" title="Full screen" disabled={!file} onClick={() => setFull(true)}>
          <Icon name="maximize" size={16} />
        </button>
        <button type="button" className="vx-icon-btn" aria-label="Download" title="Download" disabled={!file}
          onClick={() => downloadEvidence(file).catch(() => {})}>
          <Icon name="download" size={16} />
        </button>
      </div>
      {caption}
      <div className="vx-viewer-body" key={`${letter.id}:${tab}`}>
        {file ? <FileBody file={file} letter={letter} page={page} zoom={zoom} villageCode={villageCode} />
          : <div className="ev-state"><Icon name="document" size={20} /><span>No scan on this letter</span></div>}
      </div>
      {full && file && (
        <div className="vx-full" role="dialog" aria-modal="true" aria-label={`Letter ${letter.number}, full screen`}>
          <div className="vx-full-inner">
            <div className="vx-full-bar">
              {caption}
              <button type="button" ref={closeButton} className="vx-icon-btn is-on-dark" aria-label="Close full screen" onClick={closeFull}>
                <Icon name="minimize" size={16} />
              </button>
            </div>
            <div className="vx-full-body">
              <FileBody file={file} letter={letter} page={page} zoom={zoom} villageCode={villageCode} />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
