import { useId } from 'react'
import { acceptAttr } from '../../lib/letterFiles'
import Glyph from '../insights-kit/Glyph'

function FileCard({ file, onRemove }) {
  return (
    <li className={`wk-file is-${file.status}`} aria-busy={file.status === 'uploading' || undefined}>
      <Glyph name={file.status === 'error' ? 'warning' : 'file'} size={18} />
      {file.url
        ? <a href={file.url} target="_blank" rel="noreferrer" title={file.name}><bdi>{file.name}</bdi></a>
        : <bdi title={file.name}>{file.name}</bdi>}
      <button type="button" aria-label={`Remove ${file.name}`} onClick={() => onRemove(file.key)}><Glyph name="close" size={14} /></button>
      {file.error && <p className="wk-wrong">{file.error}</p>}
    </li>
  )
}

/**
 * Files of a form: a box to press or drop on, and the files under it.
 *
 * @param {{ label: string, note?: string, button: string, rule: { exts: string[] },
 *   files: { key: string, name: string, status: 'uploading' | 'ready' | 'error', url?: string, error?: string }[],
 *   onAdd: (files: File[]) => void, onRemove: (key: string) => void }} props
 */
export default function FileField({ label, note = 'optional', button, rule, files, onAdd, onRemove }) {
  const id = useId()
  return (
    <div className="wk-field wk-files">
      <span className="wk-label" id={id}>{label} <small>{note}</small></span>
      {files.length > 0 && <ul>{files.map((file) => <FileCard key={file.key} file={file} onRemove={onRemove} />)}</ul>}
      <label className="wk-drop">
        <Glyph name="upload" size={18} />{button}
        <input type="file" multiple accept={acceptAttr(rule)} aria-label={`${label}: ${button}`}
          onChange={(e) => { onAdd(Array.from(e.target.files)); e.target.value = '' }} />
      </label>
    </div>
  )
}
