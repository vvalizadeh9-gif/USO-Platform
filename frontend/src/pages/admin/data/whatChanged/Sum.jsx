import { said, signed } from './model'

/** Before, what came and went, and now: one line that adds up. A number of changes opens them. */
export default function Sum({ row, kind, onKind }) {
  const net = row.moved_in - row.moved_out
  const parts = [
    { key: 'before', name: 'Before', words: said(row.before) },
    { key: 'added', name: 'Added', words: signed(row.added, '+'), tone: 'is-added' },
    { key: 'removed', name: 'Removed', words: signed(row.removed, '−'), tone: 'is-removed' },
    { key: 'type', name: 'New type', words: net ? signed(Math.abs(net), net > 0 ? '+' : '−') : '' },
    { key: 'now', name: 'Now', words: said(row.now) },
  ].filter((p) => p.words)
  return (
    <div className="wc-sum" role="group" aria-label="Before and now">
      {parts.map(({ key, name, words, tone = '' }) => {
        const inside = <><span>{name}</span><b className={tone}>{words}</b></>
        return ['before', 'now'].includes(key) ? <div key={key}>{inside}</div> : <button key={key} type="button" aria-pressed={kind === key} onClick={() => onKind(kind === key ? 'all' : key)}>{inside}</button>
      })}
    </div>
  )
}
