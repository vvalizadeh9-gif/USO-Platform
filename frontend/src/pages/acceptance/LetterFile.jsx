import { EmailView, FileNote, ImageView, PdfView, SheetView } from '../../components/letter-files/FileViews'
import { attachmentUrl, downloadAttachment, downloadEvidence, evidenceUrl, fetchEmail, fetchSheet } from './api'
import { isSheet } from './letterFileModel'

const SOURCE = { fetchEmail, fetchSheet, attachmentUrl, downloadEvidence, downloadAttachment }

/** One file of a letter, drawn the way its kind asks. */
export default function LetterFile({ file, letter, page, zoom, code }) {
  if (!file) return <FileNote>No file on this letter</FileNote>
  const title = `Letter ${letter.number}, ${file.filename}`
  if (isSheet(file)) return <SheetView file={file} code={code} source={SOURCE} />
  if (file.viewer === 'pdf') return <PdfView src={evidenceUrl(file.id)} page={page} zoom={zoom} title={title} />
  if (file.viewer === 'image') return <ImageView src={evidenceUrl(file.id)} zoom={zoom} alt={title} />
  if (file.viewer === 'email') return <EmailView file={file} letter={letter} source={SOURCE} />
  return <FileNote onDownload={() => downloadEvidence(file)}>This file cannot be shown here.</FileNote>
}
