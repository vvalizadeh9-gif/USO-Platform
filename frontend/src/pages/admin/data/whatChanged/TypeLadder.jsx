import { Rung, Rungs } from './Rungs'
import { ENTITIES, FIELDS, cpmWord, said, signed, totalRow, typeName } from './model'

/** What there is now, and how many more or fewer than in the file before. */
function Now({ row, first }) {
  const net = row.now - row.before, isSame = !(row.added || row.removed || row.moved_in || row.moved_out)
  return (
    <>
      {!first && !isSame && <em className={net > 0 ? 'is-added' : net < 0 ? 'is-removed' : ''}>{net ? signed(Math.abs(net), net > 0 ? '+' : '−') : '±0'}</em>}
      <b>{said(row.now)}</b>
    </>
  )
}

/**
 * Sites and villages by type, in the same list as the stages. The chosen one is
 * open, with its types and its other changes. Without `onPick` both are open and only read.
 */
export default function TypeLadder({ file, entity, chosen, onPick }) {
  const first = !file.previous
  return ENTITIES.map(({ value, label, rows: key }) => {
    const isOpen = !onPick || value === entity
    const pick = (more) => onPick && (() => onPick({ entity: value, ...more }))
    const isOn = (more) => isOpen && Boolean(chosen) && (chosen.type ?? null) === (more.type ?? null) && (chosen.field ?? null) === (more.field ?? null)
    const other = file.other.filter((o) => o.entity === value).sort((a, b) => b.count - a.count)
    return (
      <Rungs key={value} id={value} icon={value === 'site' ? 'mast' : 'home'} name={label} total={<Now row={totalRow(file[key])} first={first} />} isOn={isOn({})} onPick={pick({})}>
        {isOpen && <ol>{file[key].map((row) => <Rung key={row.type} name={typeName(row.type)} title={cpmWord(row.type) ?? undefined} isOn={isOn({ type: row.type })} onPick={first ? undefined : pick({ type: row.type })}><Now row={row} first={first} /></Rung>)}</ol>}
        {isOpen && onPick && other.length > 0 && (
          <>
            <h2>Other changes</h2>
            <ol>{other.map(({ field, count }) => <Rung key={field} name={FIELDS[field]} isOn={isOn({ field })} onPick={pick({ field, kind: 'value' })}><b>{said(count)}</b></Rung>)}</ol>
          </>
        )}
      </Rungs>
    )
  })
}
