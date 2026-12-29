import { useId } from 'react'
import { acceptAttr } from '../../lib/letterFiles'
import DrawnTick from './DrawnTick'
import Glyph from '../insights-kit/Glyph'

/** One file of a form: uploading, ready, or why not. */
export function FileCard({ file, onRemove, onRetry }) {
  const isUploading = file.status === 'uploading'
  return (
    <li className={`wk-file is-${file.status}`} style={{ '--share': (file.percent ?? 0) / 100 }} aria-busy={file.status === 'uploading' || undefined}>
      {file.status === 'ready' ? <DrawnTick size={14} /> : <Glyph name={file.status === 'error' ? 'warning' : 'file'} size={14} />}
      {file.url
        ? <a href={file.url} target="_blank" rel="noreferrer" title={file.name}><bdi>{file.name}</bdi></a>
        : <bdi title={file.name}>{file.name}</bdi>}
      {isUploading && <b className="wk-percent">{file.percent ?? 0}%</b>}
      <button type="button" aria-label={`Remove ${file.name}`} onClick={() => onRemove(file.key)}><Glyph name="close" size={14} /></button>
      {isUploading && <u role="progressbar" aria-label={`Uploading ${file.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={file.percent ?? 0}><i /></u>}
      {file.error && <p className="wk-wrong">{file.error}{file.canRetry && onRetry && <button type="button" className="wk-link" onClick={() => onRetry(file.key)}>Try again</button>}</p>}
    </li>
  )
}

/**
 * Files of a form: a box to press or drop on, and the files under it.
 *
 * With a `hint` it is a solid button; the hint, which files it takes, is its tooltip.
 *
 * @param {{ label: string, note?: string, button: string, hint?: string, rule: { exts: string[] },
 *   files: { key: string, name: string, status: 'uploading' | 'ready' | 'error', url?: string, error?: string }[],
 *   onAdd: (files: File[]) => void, onRemove: (key: string) => void, onRetry?: (key: string) => void }} props
 */
export default function FileField({ label, note = 'optional', button, hint, rule, files, onAdd, onRemove, onRetry }) {
  const id = useId()
  return (
    <div className="wk-field wk-files">
      <span className="wk-label" id={id}>{label} <small>{note}</small></span>
      {files.length > 0 && <ul>{files.map((file) => <FileCard key={file.key} file={file} onRemove={onRemove} onRetry={onRetry} />)}</ul>}
      <label className={`wk-drop${hint ? ' is-tile' : ''}`} title={hint}>
        {hint ? <><span className="wk-drop-mark"><Glyph name="upload" size={14} /></span><b>{button}</b></> : <><Glyph name="upload" size={14} />{button}</>}
        <input type="file" multiple accept={acceptAttr(rule)} aria-label={`${label}: ${button}`}
          onChange={(e) => { onAdd(Array.from(e.target.files)); e.target.value = '' }} />
      </label>
    </div>
  )
}
