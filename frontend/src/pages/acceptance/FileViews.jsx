import { useCallback, useEffect, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import LetterDate from '../../components/LetterDate'
import { formatBytes } from '../../lib/numbers'
import { attachmentUrl, downloadAttachment, downloadEvidence, evidenceUrl, fetchEmail, fetchSheet } from './api'
import { isSheet, rowOfVillage } from './letterFileModel'
import { useLoad } from './useLoad'

const quiet = () => {}

/** Why the file is not here, with the way to get it. */
function FileNote({ children, onDownload, alert }) {
  return (
    <div className="av-file-note" role={alert ? 'alert' : 'status'}>
      <Glyph name={alert ? 'warning' : 'file'} size={28} />
      <span>{children}</span>
      {onDownload && <button type="button" className="ik-second-button" onClick={() => onDownload().catch(quiet)}><Glyph name="download" size={18} />Download</button>}
    </div>
  )
}

/** A PDF in the browser's own viewer, framed from this site only (nginx
 * evidence-frame.conf). Its page and zoom go along as open parameters. */
function PdfView({ src, page, zoom, title }) {
  return <iframe className="av-pdf" title={title} src={`${src}#page=${page}&${zoom === 100 ? 'view=FitH' : `zoom=${zoom}`}`} />
}

/** A picture with zoom; drag or scroll to move it. */
function ImageView({ src, zoom, alt }) {
  const box = useRef(null)
  const drag = useRef(null)
  const stop = () => { drag.current = null }
  return (
    <div ref={box} className="av-picture" tabIndex={0} role="region" aria-label={alt}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX + box.current.scrollLeft, y: e.clientY + box.current.scrollTop }
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerMove={(e) => { if (drag.current) box.current.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY) }}
      onPointerUp={stop} onPointerCancel={stop}>
      <img src={src} alt={alt} style={{ width: `${zoom}%` }} draggable={false} />
    </div>
  )
}

function EmailFiles({ email, files, onOpen }) {
  return (
    <ul className="av-email-files" aria-label="Files of the email">
      {files.map((file) => (
        <li key={file.index}>
          <Glyph name="file" size={18} /><bdi>{file.filename}</bdi><small>{formatBytes(file.size_bytes)}</small>
          {(file.kind === 'pdf' || file.kind === 'image') && <button type="button" className="wk-link" onClick={() => onOpen(file)}>Open</button>}
          <button type="button" className="wk-link" onClick={() => downloadAttachment(email.id, file).catch(quiet)}>Download</button>
        </li>
      ))}
    </ul>
  )
}

/** An email as plain text. Its HTML never reaches the page: the server sends
 * text only, and it is drawn here as text. */
function EmailView({ file, letter }) {
  const read = useCallback(() => fetchEmail(file.id), [file.id])
  const { data: mail, error } = useLoad(read)
  const [opened, setOpened] = useState(null)
  if (error) return <FileNote alert onDownload={() => downloadEvidence(file)}>This email could not be read.</FileNote>
  if (!mail) return <FileNote>Loading the email</FileNote>
  if (opened) {
    const src = attachmentUrl(file.id, opened.index)
    return (
      <div className="av-email-file">
        <button type="button" className="wk-link" onClick={() => setOpened(null)}><Glyph name="back" size={18} />Back to the email</button>
        {opened.kind === 'pdf' ? <PdfView src={src} page={1} zoom={100} title={opened.filename} /> : <ImageView src={src} zoom={100} alt={opened.filename} />}
      </div>
    )
  }
  const when = mail.date && new Date(mail.date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  const lines = [['From', mail.from], ['To', mail.to], ['Cc', mail.cc], ['Subject', mail.subject], ['Date', when]].filter(([, value]) => value)
  return (
    <div className="av-email" tabIndex={0} role="region" aria-label="Email">
      <dl className="av-facts">
        {lines.map(([name, value]) => <div key={name}><dt>{name}</dt><dd dir="auto">{value}</dd></div>)}
        <div><dt>Letter</dt><dd><LetterDate shamsi={letter.date_shamsi} iso={letter.date} /></dd></div>
      </dl>
      <pre dir="auto">{mail.text_body || 'No text in this email.'}</pre>
      {mail.attachments.length > 0 && <EmailFiles email={file} files={mail.attachments} onOpen={setOpened} />}
    </div>
  )
}

/** The first sheet of an Excel file, with the village's row marked. */
function SheetView({ file, code }) {
  const read = useCallback(() => fetchSheet(file.id), [file.id])
  const { data: sheet, error } = useLoad(read)
  const hit = useRef(null)
  const at = rowOfVillage(sheet, code)
  useEffect(() => { hit.current?.scrollIntoView?.({ block: 'nearest' }) }, [at])
  if (error) return <FileNote alert onDownload={() => downloadEvidence(file)}>This Excel file could not be read.</FileNote>
  if (!sheet) return <FileNote>Loading the Excel file</FileNote>
  return (
    <div className="av-sheet" tabIndex={0} role="region" aria-label={`Sheet ${sheet.sheet}`}>
      <table>
        <thead><tr><th scope="col"><span className="sr-only">Row</span></th>{sheet.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {sheet.rows.map((cells, i) => (
            <tr key={i} ref={i === at ? hit : undefined} className={i === at ? 'is-hit' : undefined}>
              <th scope="row">{i + 1}</th>
              {cells.map((cell, j) => <td key={sheet.columns[j]} dir="auto">{cell ?? ''}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {sheet.truncated && <p>First 1,000 rows and 26 columns</p>}
    </div>
  )
}

/** One file of a letter, drawn the way its kind asks. */
export default function FileView({ file, letter, page, zoom, code }) {
  if (!file) return <FileNote>No file on this letter</FileNote>
  const title = `Letter ${letter.number}, ${file.filename}`
  if (isSheet(file)) return <SheetView file={file} code={code} />
  if (file.viewer === 'pdf') return <PdfView src={evidenceUrl(file.id)} page={page} zoom={zoom} title={title} />
  if (file.viewer === 'image') return <ImageView src={evidenceUrl(file.id)} zoom={zoom} alt={title} />
  if (file.viewer === 'email') return <EmailView file={file} letter={letter} />
  return <FileNote onDownload={() => downloadEvidence(file)}>This file cannot be shown here.</FileNote>
}
