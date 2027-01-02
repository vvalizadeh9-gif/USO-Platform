import Glyph from '../../../components/insights-kit/Glyph'
import { Chip } from '../cells'
import { useSaveFile } from '../useSaveFile'
import { plural } from '../words'
import { dueText, isLate } from './fixWords'

/** "5 days late", "Due today", "Due in 2 days"; red only when it is late. */
export function Urgency({ fix }) {
  const text = dueText(fix)
  return isLate(fix) ? <Chip tone="bad">{text}</Chip> : <span className="dta-quiet">{text}</span>
}

const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

/** The file the contractor added for the whole site, to download. */
export function SiteFile({ taskId, file }) {
  const save = useSaveFile()
  if (!file) return <p className="dta-quiet">The contractor added no file.</p>
  return (
    <button type="button" className="fx-file" onClick={() => save(`/hc/tasks/${taskId}/file`, file.name)}>
      <Glyph name="file" size={18} />
      <span><bdi title={file.name}>{file.name}</bdi><small>{sizeText(file.size)}</small></span>
      <b>Download</b>
    </button>
  )
}

/** How many times it went from one team to another; red from the third. */
export const Moves = ({ count, many }) => (count >= many ? <Chip tone="bad">{count}</Chip> : count)

/** Days it is with its holder, and that they are late. */
export const WithThem = ({ fix }) => (
  <span className="fx-with">{plural(fix.days_open ?? 0, 'day')}{isLate(fix) && <Chip tone="bad">late</Chip>}</span>
)
