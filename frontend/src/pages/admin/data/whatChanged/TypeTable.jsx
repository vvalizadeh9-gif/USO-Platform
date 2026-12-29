import { cpmWord, signed, totalRow, typeName } from './model'

const said = (n) => n.toLocaleString('en-US')

/** A number that opens the changes behind it; plain where there is no list. */
function Count({ words, tone = '', label, title, isChosen, onPick }) {
  if (!words) return <span className="sr-only">None</span>
  if (!onPick) return <b className={tone} title={title}>{words}</b>
  return <button type="button" className={`wc-count ${tone}`} title={title} aria-label={`${label}: ${words}`} aria-pressed={isChosen} onClick={onPick}>{words}</button>
}

/** Places that have another type now, as one number: those that came less those that left. */
function moved({ moved_in: came, moved_out: left }) {
  if (!came && !left) return {}
  const net = came - left
  const why = [came && `${said(came)} came from another type`, left && `${said(left)} went to another type`].filter(Boolean).join(', ')
  return { words: net ? signed(Math.abs(net), net > 0 ? '+' : '−') : '0', title: why }
}

/**
 * Sites or villages by type: what the file before had, what came, what went and
 * what there is now. The total is the first row, and every row adds up.
 * `first`: there is no file before. `onPick({ kind, type })` opens the list; `chosen` is what is open.
 */
export default function TypeTable({ rows, first = false, chosen, onPick }) {
  const count = (kind, type) => ({ isChosen: chosen?.kind === kind && chosen.type === type, onPick: onPick && (() => onPick({ kind, type })) })
  const cells = (row, name, type) => (
    <>
      {!first && (
        <>
          <td>{said(row.before)}</td>
          <td><Count words={signed(row.added, '+')} tone="is-added" label={`Added, ${name}`} {...count('added', type)} /></td>
          <td><Count words={signed(row.removed, '−')} tone="is-removed" label={`Removed, ${name}`} {...count('removed', type)} /></td>
          <td>{type && <Count {...moved(row)} label={`New type, ${name}`} {...count('type', type)} />}</td>
        </>
      )}
      <td>{said(row.now)}</td>
    </>
  )
  return (
    <table className="wc-types">
      <thead><tr><th scope="col">Type</th>{!first && <><th scope="col">Before</th><th scope="col">Added</th><th scope="col">Removed</th><th scope="col" title="Changed from one type to another">New type</th></>}<th scope="col">Now</th></tr></thead>
      <tbody>
        <tr className="is-total"><th scope="row">All</th>{cells(totalRow(rows), 'all types', null)}</tr>
        {rows.map((row) => <tr key={row.type}><th scope="row" title={cpmWord(row.type) ?? undefined}>{typeName(row.type)}</th>{cells(row, typeName(row.type), row.type)}</tr>)}
      </tbody>
    </table>
  )
}
