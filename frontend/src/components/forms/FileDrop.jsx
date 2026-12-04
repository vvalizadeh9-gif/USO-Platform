// UEP-35: a drop box for one kind of letter file (Scan or Attachments).
// Drag and drop or browse; every file gets a card with its size, a preview
// link when the browser can show it, and a remove button. A refused file
// shows why on its own card, next to the box it was meant for.
import { useId, useRef, useState } from 'react'
import Icon from '../Icon'
import { MAX_FILE_MB, acceptAttr, canPreview, formatBytes, iconFor } from '../../lib/letterFiles'

function FileCard({ file, onRemove }) {
  const failed = file.status === 'error'
  const uploading = file.status === 'uploading'
  const name = canPreview(file.name) && file.url && !failed
    ? <a className="fd-name" href={file.url} target="_blank" rel="noreferrer" title={`Preview ${file.name}`}>{file.name}</a>
    : <span className="fd-name" title={file.name}>{file.name}</span>
  return (
    <li className={`fd-card${failed ? ' is-error' : ''}`}>
      <span className="fd-thumb" aria-hidden="true">
        {file.thumb && !failed ? <img src={file.thumb} alt="" /> : <Icon name={failed ? 'warning' : iconFor(file.name)} size={16} />}
      </span>
      <span className="fd-text">
        {name}
        <span className="fd-meta">
          {failed ? file.error : uploading ? 'Uploading…' : formatBytes(file.size)}
        </span>
      </span>
      {uploading && <span className="spinner fd-spin" aria-hidden="true" />}
      <button type="button" className="fd-remove" aria-label={`Remove ${file.name}`} title="Remove"
        disabled={uploading} onClick={() => onRemove(file.key)}>
        <Icon name="close" size={16} />
      </button>
    </li>
  )
}

/**
 * @param {{ rule: import('../../lib/letterFiles').SCAN_RULE, files: object[],
 *   onAdd: (files: File[]) => void, onRemove: (key: string) => void,
 *   compact?: boolean, routed?: boolean }} props
 */
export default function FileDrop({ rule, files, onAdd, onRemove, compact = false, routed = false }) {
  const input = useRef(null)
  const [over, setOver] = useState(false)
  const id = useId()
  const add = (list) => {
    const picked = Array.from(list || [])
    if (picked.length) onAdd(picked)
  }
  const browse = () => input.current?.click()
  // In the panel, a box that holds files gives its height to the file list.
  const slim = compact && files.length > 0
  const drag = {
    onDragEnter: (e) => { e.preventDefault(); setOver(true) },
    onDragOver: (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy' },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) },
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setOver(false); add(e.dataTransfer?.files) },
  }
  const hint = `${rule.hint} · ${MAX_FILE_MB} MB`
  return (
    <div className={`fd${compact ? ' is-compact' : ''}${over || routed ? ' is-over' : ''}`} role="group" aria-labelledby={`${id}-label`} {...drag}>
      <span className="fd-label" id={`${id}-label`}>{rule.label} (optional)</span>
      {slim ? (
        <div className="fd-head">
          <span className="fd-head-label">{rule.label}<span className="fd-opt"> · optional</span></span>
          <button type="button" className="fd-add" onClick={browse} aria-describedby={`${id}-hint`} title={`Drop or browse · ${hint}`}>
            <Icon name="add" size={16} />Add<span className="sr-only"> {rule.label.toLowerCase()} files</span>
          </button>
          <span className="sr-only" id={`${id}-hint`}>{hint}</span>
        </div>
      ) : (
        <button type="button" className="fd-box" aria-describedby={`${id}-hint`} onClick={browse} title={`Drop or browse · ${hint}`}>
          <Icon name="upload" size={16} />
          <span className="fd-box-text">
            <span className="fd-box-main">{rule.label}<span className="fd-opt"> · optional</span></span>
            <span className="fd-box-hint" id={`${id}-hint`}>{files.length ? 'Add more · ' : ''}{hint}</span>
          </span>
        </button>
      )}
      <input ref={input} type="file" hidden multiple accept={acceptAttr(rule)} tabIndex={-1}
        onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      {files.length > 0 && (
        <ul className="fd-list" aria-label={`${rule.label} files`} aria-live="polite">
          {files.map((f) => <FileCard key={f.key} file={f} onRemove={onRemove} />)}
        </ul>
      )}
    </div>
  )
}
