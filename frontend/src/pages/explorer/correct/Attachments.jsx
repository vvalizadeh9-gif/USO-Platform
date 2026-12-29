import Glyph from '../../../components/insights-kit/Glyph'
import { Fa } from '../../../components/work/parts'
import FileField, { FileCard } from '../../../components/work-kit/FileField'
import { MAX_FILES, acceptAttr } from '../../../lib/letterFiles'
import { REPORT_ACCEPT } from '../../../lib/villageReport'
import { letterFileUrl, reportFileUrl } from '../api'
import { lettersOf } from './correctModel'
import { LETTER_RULE, reportSlot } from './uploads'

/** A button that picks one file. */
function Pick({ children, label, accept, onFile }) {
  return (
    <label className="cr-pick">{children}
      <input type="file" accept={accept} aria-label={label} onChange={(e) => { const [file] = e.target.files; e.target.value = ''; if (file) onFile(file) }} /></label>
  )
}

/** A file the record has: open it, put another in its place, or take it away. */
function Held({ name, url, gone, accept, onReplace, onRemove, onUndo }) {
  return (
    <div className={`cr-file${gone ? ' is-gone' : ''}`}>
      <Glyph name="file" size={14} />
      {gone ? <s><bdi>{name}</bdi></s> : <a href={url} target="_blank" rel="noreferrer" title={`Open ${name}`}><bdi>{name}</bdi></a>}
      {gone ? <><small>Removed</small><button type="button" aria-label={`Keep ${name}`} onClick={onUndo}>Undo</button></> : (
        <>
          <Pick label={`Replace ${name}`} accept={accept} onFile={onReplace}>Replace</Pick>
          <button type="button" aria-label={`Remove ${name}`} onClick={onRemove}>Remove</button>
        </>
      )}
    </div>
  )
}

/** The files of the ticked villages' ICT or CRA letter. */
export function LetterFiles({ part, chosen, draft, files, onGone, error }) {
  const held = lettersOf(chosen, part), cards = draft.uploads.filter((c) => c.slot === part)
  const isGone = (f) => draft.gone.includes(`${part}:${f.key}`)
  const room = MAX_FILES - held.filter((f) => !isGone(f)).length - cards.filter((c) => c.status !== 'error').length
  const accept = acceptAttr(LETTER_RULE)
  return (
    <div className="is-wide cr-files">
      {held.length > 0 && (
        <div className="wk-field"><span className="wk-label">Letter files</span>
          <ul>{held.map((f) => (
            <li key={f.key}><Held name={f.name} url={letterFileUrl(f.site, f.id)} gone={isGone(f)} accept={accept}
              onRemove={() => onGone(`${part}:${f.key}`, true)} onUndo={() => onGone(`${part}:${f.key}`, false)}
              onReplace={(file) => { onGone(`${part}:${f.key}`, true); files.add(part, [file], room + 1) }} /></li>
          ))}</ul></div>
      )}
      <FileField label={held.length ? 'New files' : 'Letter files'} button="Add files" hint={LETTER_RULE.hint} rule={LETTER_RULE} files={cards}
        onAdd={(picked) => files.add(part, picked, room)} onRemove={files.drop} onRetry={files.retry} />
      {error && <p className="wk-wrong">{error}</p>}
    </div>
  )
}

function Report({ village, card, gone, files, onGone }) {
  const slot = reportSlot(village.id), held = village.report
  const add = (file) => files.add(slot, [file])
  return (
    <li>
      <span className="cr-whose"><Fa>{village.info.name.value}</Fa><small>{village.code}</small></span>
      {held && !card && <Held name={held.name} url={reportFileUrl(held.id)} gone={gone} accept={REPORT_ACCEPT}
        onRemove={() => onGone(slot, true)} onUndo={() => onGone(slot, false)} onReplace={add} />}
      {card && <ul className="wk-files"><FileCard file={card} onRemove={files.drop} onRetry={files.retry} /></ul>}
      {!held && !card && <div className="cr-file is-none"><span>No report</span><Pick label={`Add the SSV report of ${village.code}`} accept={REPORT_ACCEPT} onFile={add}>Add report</Pick></div>}
    </li>
  )
}

/** The SSV report of each village of one site. */
export function SsvReports({ site, draft, files, onGone, error }) {
  return (
    <div className="is-wide cr-files cr-reports">
      <div className="wk-field"><span className="wk-label" title="Excel form or SSV ZIP. Each one is checked by Resolution 283.">SSV reports <small>Excel or ZIP</small></span>
        <ul>{site.villages.map((v) => (
          <Report key={v.id} village={v} files={files} onGone={onGone} gone={draft.gone.includes(reportSlot(v.id))}
            card={draft.uploads.find((c) => c.slot === reportSlot(v.id))} />
        ))}</ul></div>
      {error && <p className="wk-wrong">{error}</p>}
    </div>
  )
}
