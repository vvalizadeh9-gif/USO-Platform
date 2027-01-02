import { useState } from 'react'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import { FieldError } from '../../components/work-kit/Field'
import { detailMessage } from '../../lib/apiError'
import { MAX_FILE_MB, acceptAttr } from '../../lib/letterFiles'

const RULE = { exts: ['pdf', 'zip', 'jpg', 'jpeg', 'xlsx', 'xls'] }
const NOT_SAVED = 'The file was not saved. Please try again.'

/** One optional file for the whole site: photos, alarms, a report. It is saved
 * as soon as it is chosen, and can be added until the coordinator decides.
 * @param {{ task: { id: number, file?: { name: string } | null }, onChange?: () => void }} props */
export default function SiteFileField({ task, onChange }) {
  const [file, setFile] = useState(task.file ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const url = `/hc/tasks/${task.id}/file`
  const run = async (step) => {
    setBusy(true)
    setError('')
    try {
      setFile(await step())
      onChange?.()
    } catch (err) {
      setError(detailMessage(err, NOT_SAVED))
    } finally {
      setBusy(false)
    }
  }
  const choose = (chosen) => {
    if (!chosen) return
    if (chosen.size > MAX_FILE_MB * 1024 * 1024) { setError(`The file is larger than ${MAX_FILE_MB} MB.`); return }
    const body = new FormData()
    body.append('file', chosen)
    run(async () => (await api.put(url, body)).data)
  }
  const remove = () => run(async () => { await api.delete(url); return null })

  return (
    <div className="wk-field fx-upload">
      <span className="wk-label">File for the whole site <small>optional</small></span>
      {file ? (
        <div className="fx-file"><Glyph name="file" size={18} /><span><bdi title={file.name}>{file.name}</bdi></span>
          <button type="button" className="ik-round" aria-label={`Remove ${file.name}`} disabled={busy} onClick={remove}><Glyph name="close" size={16} /></button>
        </div>
      ) : (
        <label className="wk-drop" aria-busy={busy || undefined}>
          <Glyph name="upload" size={14} />{busy ? 'Uploading' : 'Choose a file'}
          <input type="file" accept={acceptAttr(RULE)} disabled={busy} aria-label="File for the whole site" onChange={(e) => { choose(e.target.files[0]); e.target.value = '' }} />
        </label>
      )}
      <p className="dta-quiet">PDF, ZIP, JPG or Excel, up to {MAX_FILE_MB} MB</p>
      <FieldError role="alert">{error}</FieldError>
    </div>
  )
}
