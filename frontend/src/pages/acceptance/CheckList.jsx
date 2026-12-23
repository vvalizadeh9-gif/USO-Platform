import { useEffect, useRef } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import TickBox from '../../components/work-kit/TickBox'
import { useRowGlide } from '../../components/work-kit/useRowGlide'
import { LetterNo, NameCell, SiteCell, TechCells } from './AcceptanceBits'
import { dueWords } from './checkModel'
import { villages } from './words'

/** The reason and owner: the contractor's words on a letter, which a press
 * changes; on a recovery they stand. */
function WhyCell({ row, open, readOnly, onChange }) {
  const words = <><b>{row.reason || row.category || 'No reason'}</b><small>{row.ownerName || 'No owner'}</small></>
  if (row.isRecovery) return <span className="av-why wk-two">{words}</span>
  if (!row.has_rejection) return null
  if (readOnly) return <span className="av-why wk-two">{words}</span>
  return (
    <button type="button" className={`av-why is-open-to-change wk-two${row.category ? '' : ' is-wrong'}`} aria-expanded={open}
      title={`${row.reason ?? 'No reason'}, owner ${row.ownerName ?? 'not known'}. Press to change.`}
      onClick={(e) => { e.stopPropagation(); onChange(row) }}>
      {words}
    </button>
  )
}

function CheckRow({ row, chosen, ticked, changing, leaving, readOnly, on }) {
  const words = row.isRecovery ? { back: 'Send back', yes: 'Approve' } : { back: 'Return', yes: 'Confirm' }
  const press = (run) => (e) => { e.stopPropagation(); run([row]) }
  return (
    <li data-row-key={row.key} className={`av-check${chosen ? ' is-chosen' : ''}${leaving ? ` is-leaving-${leaving}` : ''}`} onClick={() => on.choose(row)}>
      {readOnly ? <span /> : <TickBox label={`Select ${row.village_code}`} checked={ticked} onChange={() => on.tick(row)} />}
      <NameCell row={row} chosen={chosen} onOpen={() => on.choose(row)} />
      <span className="av-c-site"><SiteCell row={row} /></span>
      <TechCells techs={row.techs} />
      <span className="av-why-cell"><WhyCell row={row} open={changing} readOnly={readOnly} onChange={on.change} /></span>
      {!readOnly && <button type="button" className="av-act is-back" aria-label={`${words.back} ${row.village_code}`} title={words.back} onClick={press(on.askBack)}><Glyph name="undo" size={18} /></button>}
      {!readOnly && <button type="button" className="av-act is-yes" aria-label={`${words.yes} ${row.village_code}`} title={words.yes} onClick={press(on.confirm)}><Glyph name="tick" size={18} /></button>}
    </li>
  )
}

function GroupLine({ group, open, ticks, readOnly, on }) {
  const { letter, rows } = group
  const ticked = rows.filter((row) => ticks.has(row.key)).length
  const due = dueWords(group.due)
  return (
    <div className="av-group-line">
      {readOnly ? <span /> : <TickBox label={letter ? `Select all of letter ${letter.number}` : 'Select all recovered villages'} checked={ticked === rows.length}
        some={ticked > 0 && ticked < rows.length} onChange={() => on.tickGroup(group)} />}
      <button type="button" aria-expanded={open} onClick={() => on.open(open ? null : group.id)}>
        <b>{letter ? <>Letter <LetterNo no={letter.number} /></> : 'Recovered villages'}</b>
        <span className="av-from">{[letter?.contractor, villages(rows.length)].filter(Boolean).join(', ')}</span>
        <span className={due.late ? 'is-late' : undefined}>{due.text}</span>
        <Glyph name="chevron" size={16} />
      </button>
    </div>
  )
}

/**
 * The recovered villages and the letters; one is open and shows its villages.
 * @param {{ groups: object[], openId: string | null, chosen: string | null, ticks: Set<string>, changing: string | null,
 *   leaving: { keys: Set<string>, way: string } | null, readOnly?: boolean, on: Record<string, Function> }} props
 */
export default function CheckList({ groups, openId, chosen, ticks, changing, leaving, readOnly = false, on }) {
  const boxRef = useRef(null)
  const open = groups.find((group) => group.id === openId)
  useRowGlide(boxRef, `${openId}:${open?.rows.map((row) => row.key).join() ?? ''}`)
  // The chosen village stays in sight, also when a form takes room from the list.
  useEffect(() => { boxRef.current?.querySelector('.av-check.is-chosen')?.scrollIntoView?.({ block: 'nearest' }) }, [chosen, changing])
  return (
    <div className="wk-rows av-groups" ref={boxRef}>
      {groups.map((group) => (
        <section key={group.id} className={group === open ? 'is-open' : undefined} aria-label={group.letter ? `Letter ${group.letter.number}` : 'Recovered villages'}>
          <GroupLine group={group} open={group === open} ticks={ticks} readOnly={readOnly} on={on} />
          {group === open && (
            <ul>
              {group.rows.map((row) => (
                <CheckRow key={row.key} row={row} chosen={row.key === chosen} ticked={ticks.has(row.key)} changing={changing === row.key}
                  leaving={leaving?.keys.has(row.key) ? leaving.way : null} readOnly={readOnly} on={on} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}
