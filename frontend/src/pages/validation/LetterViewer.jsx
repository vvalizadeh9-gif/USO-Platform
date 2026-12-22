// ICT / CRA validation's letter viewer (UEP-32 §4.4): the letter on the
// right, one pill per file, the scan fitted to the width, and an Excel
// attachment as a read-only grid with the focused village's row highlighted. Full screen
// covers the work area; Esc closes it and focus returns to the button.
import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { detailMessage } from '../../lib/apiError'
import { toPersianDigits } from '../../lib/persianDigits'
import { downloadEvidence, evidenceUrl, fetchSheet } from './api'
import { EmailView, ImageView, PdfView } from './EvidenceViewer'
import { AuthorityBadge, KIND_TAG } from './LetterStrip'
import { matchRow } from './villageModel'

const isSheet = (file) => file.kind === 'attachment' && /\.xlsx$/i.test(file.filename)

/** "Scan · PDF" for a scan (numbered when there are several); an attachment by its file name. */
function pillLabel(file, scans) {
  if (file.kind !== 'scan') return file.filename
  const number = scans.length > 1 ? ` ${scans.indexOf(file) + 1}` : ''
  return `Scan${number} · ${KIND_TAG[file.viewer] || 'FILE'}`
}

/** A sheet this narrow is fitted to the panel; a wider one keeps its columns readable. */
const FIT_COLUMNS = 10

const ZOOMS = ['fit', 125, 150, 200]

/** An Excel file's first sheet, read-only. `load` reads it (Explorer has its own route). */
export function SheetGrid({ file, villageCode, load = fetchSheet }) {
  const [sheet, setSheet] = useState(null)
  const [error, setError] = useState(null)
  const hit = useRef(null)
  useEffect(() => {
    let live = true
    setSheet(null)
    setError(null)
    load(file.id)
      .then((data) => { if (live) setSheet(data) })
      .catch((err) => { if (live) setError(detailMessage(err, 'The workbook could not be read')) })
    return () => { live = false }
  }, [file.id, load])
  const row = matchRow(sheet, villageCode)
  useEffect(() => { hit.current?.scrollIntoView?.({ block: 'nearest' }) }, [row])

  if (error) return <div className="ev-state" role="alert"><Icon name="warning--alt" size={20} /><span>{error}</span></div>
  if (!sheet) return <div className="ev-state" aria-busy="true">Loading the sheet…</div>
  return (
    <div className={`vx-sheet${sheet.columns.length <= FIT_COLUMNS ? ' is-fit' : ''}`} tabIndex={0} aria-label={`Sheet ${sheet.sheet}`}>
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
  if (isSheet(file)) return <SheetGrid file={file} villageCode={villageCode} />
  if (file.viewer === 'pdf') return <PdfView src={evidenceUrl(file.id)} page={page} zoom={zoom} title={title} />
  if (file.viewer === 'image') return <ImageView src={evidenceUrl(file.id)} zoom={zoom === 'fit' ? 100 : zoom} alt={title} />
  if (file.viewer === 'email') {
    return <EmailView file={file} letter={{ letter_date: letter.date, letter_date_shamsi: letter.date_shamsi }} />
  }
  return <div className="ev-state"><Icon name="document" size={20} /><span>This file cannot be shown here.</span></div>
}

export default function LetterViewer({ authority, letter, villageCode }) {
  const scans = letter?.evidence.filter((e) => e.kind === 'scan') || []
  const files = [...scans, ...(letter?.evidence.filter((e) => e.kind !== 'scan') || [])]
  const [fileId, setFileId] = useState(null)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState('fit')
  const [full, setFull] = useState(false)
  const fullButton = useRef(null)
  const closeButton = useRef(null)

  const pick = (id) => { setFileId(id); setPage(1); setZoom('fit') }
  useEffect(() => { pick(null) }, [letter?.id])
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
  const file = files.find((f) => f.id === fileId) || files[0]
  const isPdf = file?.viewer === 'pdf'
  const zoomAt = ZOOMS.indexOf(zoom)
  const caption = (
    <p className="vx-viewer-caption">
      <b>Letter <bdi dir="rtl" className="fa">{toPersianDigits(letter.number)}</bdi></b>
      {letter.contractor && <> · <bdi dir="rtl" className="fa">{letter.contractor}</bdi></>}
      {letter.date_shamsi && <> · <bdi dir="rtl" className="fa">{toPersianDigits(letter.date_shamsi)}</bdi></>}
    </p>
  )

  return (
    <section className="vx-card vx-viewer" aria-label={`Letter ${letter.number}`}>
      <header className="vx-viewer-head">
        <AuthorityBadge authority={authority} />
        {caption}
        <button type="button" className="fr-link vx-download" disabled={!file} onClick={() => downloadEvidence(file).catch(() => {})}>
          Download
        </button>
      </header>
      <div className="vx-viewer-bar">
        {files.length > 0 && (
          <div className="vx-tabs" role="tablist" aria-label="Letter files">
            {files.map((f) => (
              <button key={f.id} type="button" role="tab" aria-selected={f === file} className="vx-tab" title={f.filename} onClick={() => pick(f.id)}>
                <bdi className="vx-tab-name">{pillLabel(f, scans)}</bdi>
              </button>
            ))}
          </div>
        )}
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
        {(isPdf || file?.viewer === 'image') && (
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
      </div>
      <div className="vx-viewer-body" key={`${letter.id}:${file?.id}`}>
        {file ? <FileBody file={file} letter={letter} page={page} zoom={zoom} villageCode={villageCode} />
          : <div className="ev-state"><Icon name="document" size={20} /><span>No file on this letter</span></div>}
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
