// Every province or CRA region on the chosen layer: only the state the page
// shows. The header and the total stay in view, the rows scroll.
import { useEffect, useRef } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { useTip } from '../../../components/insights-kit/tip'
import { SHAPE_WORDS, fmtNumber, fmtShare, isBehind, shortName, sortRows, tipOf, titleOf, toneOf } from './coverageMap'

const capital = (word) => word[0].toUpperCase() + word.slice(1)

/**
 * @param {{ layer: object, measure: object, rows: object[], unplaced: object[], total: { name: string, count: number, rate: number },
 *   sort: { key: string, dir: number }, chosen: string | null, near: string | null, onSort: (key: string) => void,
 *   onChoose: (id: string | null) => void, onNear: (id: string | null) => void }} props
 */
export default function PlacesList({ layer, measure, rows, unplaced, total, sort, chosen, near, onSort, onChoose, onNear }) {
  const box = useRef(null)
  const view = `${layer.key}|${measure.state}|${measure.form}|${sort.key}|${sort.dir}`
  // Another list starts at its top; the chosen place is always in view.
  useEffect(() => {
    if (box.current) box.current.scrollTop = 0
  }, [view])
  useEffect(() => {
    if (chosen) box.current?.querySelector('tr.is-on')?.scrollIntoView?.({ block: 'nearest' })
  }, [chosen, view])

  const { state } = measure
  const longest = Math.max(1, total.rate ?? 0, ...rows.map((r) => r.rate ?? 0))
  const look = { tone: toneOf(layer, state), state, longest, national: total.rate }
  const heads = [['name', 'Name'], ['count', capital(layer.unit)], ['rate', 'Share']]
  return (
    <section className="ik-card is-places" aria-labelledby="im-places-title">
      <header>
        <h2 id="im-places-title">{SHAPE_WORDS[layer.shape].title}</h2>
        <p>{titleOf(layer, state)}</p>
      </header>
      <div ref={box} className="im-table">
        <table aria-labelledby="im-places-title">
          <thead>
            <tr>
              {heads.map(([key, name]) => (
                <th key={key} scope="col" aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                  <button type="button" onClick={() => onSort(key)}>
                    {name}{sort.key === key && <span className={sort.dir > 0 ? 'is-up' : 'is-down'}><Glyph name="chevron" size={14} /></span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortRows(rows, sort).map((row) => (
              <PlaceRow key={row.id} row={row} look={look} chosen={row.id === chosen} near={row.id === near}
                onChoose={() => onChoose(row.id === chosen ? null : row.id)} onNear={onNear} />
            ))}
            {unplaced.map((row) => (
              <tr key={row.id} className="is-unplaced">
                <th scope="row"><span>{row.name}</span></th>
                <td>{fmtNumber(row.count)}</td>
                <Share rate={row.rate} tone="grey" longest={longest} national={null} />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row"><span>{total.name}</span></th>
              <td>{fmtNumber(total.count)}</td>
              <Share rate={total.rate} tone={look.tone} longest={longest} national={null} />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

function PlaceRow({ row, look, chosen, near, onChoose, onNear }) {
  const tip = useTip()
  const { few } = row.figures
  const { onMouseEnter, onMouseLeave, onFocus, onBlur } = tip(tipOf(row.name, row.figures))
  return (
    // The whole row can be clicked; the name is the button for the keyboard.
    <tr className={[chosen && 'is-on', near && 'is-near'].filter(Boolean).join(' ') || undefined} onClick={onChoose}
      onMouseEnter={(e) => { onNear(row.id); onMouseEnter(e) }} onMouseLeave={(e) => { onNear(null); onMouseLeave(e) }}>
      <th scope="row">
        <button type="button" aria-pressed={chosen} onClick={(e) => { e.stopPropagation(); onChoose() }}
          onFocus={(e) => { onNear(row.id); onFocus(e) }} onBlur={(e) => { onNear(null); onBlur(e) }}>{shortName(row.name)}</button>
      </th>
      <td>{fmtNumber(row.count)}</td>
      <Share rate={row.rate} tone={few ? 'grey' : look.tone} longest={look.longest} national={look.national}
        behind={!few && isBehind(row.rate, look.national, look.state)} missing={look.state === 'done'} />
    </tr>
  )
}

/** Bar, black line for the whole, share. The gap to the whole is pale red. */
function Share({ rate, tone, longest, national, behind = false, missing = false }) {
  const at = (value) => `${((value ?? 0) / longest) * 100}%`
  return (
    <td className="im-share">
      <div>
        <u className="im-bar" aria-hidden="true">
          {behind && missing && <i className="is-missing" style={{ width: at(national) }} />}
          <i className={`is-${tone}`} style={{ width: at(rate) }} />
          {national != null && <s style={{ left: at(national) }} />}
        </u>
        <b className={behind ? 'is-behind' : undefined}>{fmtShare(rate)}</b>
      </div>
    </td>
  )
}
