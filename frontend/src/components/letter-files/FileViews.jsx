import { useCallback, useEffect, useRef, useState } from 'react'
import LetterDate from '../LetterDate'
import Glyph from '../insights-kit/Glyph'
import { useLoad } from '../useLoad'
import { formatBytes } from '../../lib/numbers'
import { pointOf } from '../../lib/pageZoom'
import { rowOfVillage } from './sheetRow'
import '../../styles/letter-files.css'

/**
 * Where the files of a letter are read from. Each app has its own routes, so
 * each hands over its own; keep the object stable between renders.
 * @typedef {{ fetchEmail: (id: number) => Promise<object>, fetchSheet: (id: number) => Promise<object>,
 *   attachmentUrl: (id: number, index: number) => string, downloadEvidence: (file: object) => Promise<void>,
 *   downloadAttachment: (id: number, attachment: object) => Promise<void> }} FileSource
 */

const quiet = () => {}

/** Why the file is not here, with the way to get it. */
export function FileNote({ children, onDownload, alert }) {
  return (
    <div className="lf-file-note" role={alert ? 'alert' : 'status'}>
      <Glyph name={alert ? 'warning' : 'file'} size={28} />
      <span>{children}</span>
      {onDownload && <button type="button" className="ik-second-button" onClick={() => onDownload().catch(quiet)}><Glyph name="download" size={18} />Download</button>}
    </div>
  )
}

/** A PDF in the browser's own viewer, framed from this site only (nginx
 * evidence-frame.conf). Its page and zoom go along as open parameters;
 * navpanes=0 keeps its strip of small pages closed, so the page has the room. */
export function PdfView({ src, page, zoom, title }) {
  return <iframe className="lf-pdf" title={title} src={`${src}#navpanes=0&page=${page}&${zoom === 100 ? 'view=FitH' : `zoom=${zoom}`}`} />
}

/** A picture with zoom; drag or scroll to move it. */
export function ImageView({ src, zoom, alt }) {
  const box = useRef(null)
  const drag = useRef(null)
  const stop = () => { drag.current = null }
  return (
    <div ref={box} className="lf-picture" tabIndex={0} role="region" aria-label={alt}
      onPointerDown={(e) => {
        const at = pointOf(e)
        drag.current = { x: at.x + box.current.scrollLeft, y: at.y + box.current.scrollTop }
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const at = pointOf(e)
        box.current.scrollTo(drag.current.x - at.x, drag.current.y - at.y)
      }}
      onPointerUp={stop} onPointerCancel={stop}>
      <img src={src} alt={alt} style={{ width: `${zoom}%` }} draggable={false} />
    </div>
  )
}

function EmailFiles({ email, files, source, onOpen }) {
  return (
    <ul className="lf-email-files" aria-label="Files of the email">
      {files.map((file) => (
        <li key={file.index}>
          <Glyph name="file" size={18} /><bdi>{file.filename}</bdi><small>{formatBytes(file.size_bytes)}</small>
          {(file.kind === 'pdf' || file.kind === 'image') && <button type="button" className="lf-link" onClick={() => onOpen(file)}>Open</button>}
          <button type="button" className="lf-link" onClick={() => source.downloadAttachment(email.id, file).catch(quiet)}>Download</button>
        </li>
      ))}
    </ul>
  )
}

/** An email as plain text. Its HTML never reaches the page: the server sends
 * text only, and it is drawn here as text. `letter` adds its date.
 * @param {{ file: object, letter?: object, source: FileSource }} props */
export function EmailView({ file, letter, source }) {
  const read = useCallback(() => source.fetchEmail(file.id), [file.id, source])
  const { data: mail, error } = useLoad(read)
  const [opened, setOpened] = useState(null)
  if (error) return <FileNote alert onDownload={() => source.downloadEvidence(file)}>This email could not be read.</FileNote>
  if (!mail) return <FileNote>Loading the email</FileNote>
  if (opened) {
    const src = source.attachmentUrl(file.id, opened.index)
    return (
      <div className="lf-email-file">
        <button type="button" className="lf-link" onClick={() => setOpened(null)}><Glyph name="back" size={18} />Back to the email</button>
        {opened.kind === 'pdf' ? <PdfView src={src} page={1} zoom={100} title={opened.filename} /> : <ImageView src={src} zoom={100} alt={opened.filename} />}
      </div>
    )
  }
  const when = mail.date && new Date(mail.date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  const lines = [['From', mail.from], ['To', mail.to], ['Cc', mail.cc], ['Subject', mail.subject], ['Date', when]].filter(([, value]) => value)
  return (
    <div className="lf-email" tabIndex={0} role="region" aria-label="Email">
      <dl className="lf-email-head">
        {lines.map(([name, value]) => <div key={name}><dt>{name}</dt><dd dir="auto">{value}</dd></div>)}
        {letter && <div><dt>Letter</dt><dd><LetterDate shamsi={letter.date_shamsi} iso={letter.date} /></dd></div>}
      </dl>
      <pre dir="auto">{mail.text_body || 'No text in this email.'}</pre>
      {mail.attachments.length > 0 && <EmailFiles email={file} files={mail.attachments} source={source} onOpen={setOpened} />}
    </div>
  )
}

/** The first sheet of an Excel file, with the village's row marked.
 * @param {{ file: object, code?: string, source: FileSource }} props */
export function SheetView({ file, code, source }) {
  const read = useCallback(() => source.fetchSheet(file.id), [file.id, source])
  const { data: sheet, error } = useLoad(read)
  const hit = useRef(null)
  const at = rowOfVillage(sheet, code)
  useEffect(() => { hit.current?.scrollIntoView?.({ block: 'nearest' }) }, [at])
  if (error) return <FileNote alert onDownload={() => source.downloadEvidence(file)}>This Excel file could not be read.</FileNote>
  if (!sheet) return <FileNote>Loading the Excel file</FileNote>
  return (
    <div className="lf-sheet" tabIndex={0} role="region" aria-label={`Sheet ${sheet.sheet}`}>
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
