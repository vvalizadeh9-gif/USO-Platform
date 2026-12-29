import Glyph from '../../components/insights-kit/Glyph'

/** What can be done with the ticked sites. Nothing until one is ticked. */
export default function BulkBar({ count, exporting, onExport, onCorrect, onCopy, onClear }) {
  if (!count) return null
  return (
    <div className="xp-bulk" role="region" aria-label="Selected sites">
      <b>{count.toLocaleString('en-US')} selected</b>
      {onExport && (
        <button type="button" aria-busy={exporting} onClick={exporting ? undefined : onExport}>
          <Glyph name="download" />{exporting ? 'Preparing' : 'Export'}
        </button>
      )}
      {onCorrect && <button type="button" onClick={onCorrect}><Glyph name="edit" />Correct</button>}
      <button type="button" onClick={onCopy}><Glyph name="copy" />Copy IDs</button>
      <button type="button" aria-label="Clear the selection" title="Clear the selection" onClick={onClear}><Glyph name="close" size={14} /></button>
    </div>
  )
}
