import { useEffect, useRef } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { useTip } from '../../../components/insights-kit/tip'
import { SHAPE_WORDS, fmtNumber, fmtShare, shortName, sortRows, tipOf, toneOf } from './coverageMap'

/** One place a row: name, bar with the line of the country, share, how many, how many short. */
export default function PlacesList({ layer, measure, rows, unplaced, total, sort, chosen, near, onSort, onChoose, onNear }) {
  const box = useRef(null), tip = useTip(), { state } = measure
  const view = `${layer.key}|${state}|${measure.form}|${sort.key}|${sort.dir}`
  useEffect(() => { if (box.current) box.current.scrollTop = 0 }, [view])
  useEffect(() => { if (chosen) box.current?.querySelector('tr.is-on')?.scrollIntoView?.({ block: 'nearest' }) }, [chosen, view])
  const longest = Math.max(1, total.rate ?? 0, ...rows.map((r) => r.rate ?? 0)), at = (v) => `${((v ?? 0) / longest) * 100}%`
  const tone = toneOf(layer, state), words = SHAPE_WORDS[layer.shape]
  const head = (key, name) => (
    <th key={key} scope="col" className={`is-${key}`} aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => onSort(key)}>{name}{sort.key === key && <span className={sort.dir > 0 ? 'is-up' : 'is-down'}><Glyph name="chevron" size={14} /></span>}</button>
    </th>
  )
  const bar = (r, look) => <td className="pl-bar"><u><i className={`is-${look}`} style={{ width: at(r.rate) }} /></u></td>
  return (
    <section className="ik-card is-places pl-card" aria-labelledby="im-places-title">
      <header>
        <h2 id="im-places-title">{words.title}</h2>
      </header>
      <div ref={box} className="im-table" style={{ '--nat': (total.rate ?? 0) / longest }}>
        <table aria-labelledby="im-places-title">
          <thead><tr>{head('name', 'Name')}<th className="pl-nat"><span>{total.name}</span></th>{head('rate', 'Share')}{head('count', layer.unit === 'sites' ? 'Sites' : 'Villages')}</tr></thead>
          <tbody>
            {sortRows(rows, sort).map((r) => {
              const { onMouseEnter, onMouseLeave, onFocus, onBlur } = tip(tipOf(r.name, r.figures)), choose = () => onChoose(r.id === chosen ? null : r.id)
              return (
                <tr key={r.id} className={[r.id === chosen && 'is-on', r.id === near && 'is-near'].filter(Boolean).join(' ') || undefined} onClick={choose}
                  onMouseEnter={(e) => { onNear(r.id); onMouseEnter(e) }} onMouseLeave={(e) => { onNear(null); onMouseLeave(e) }}>
                  <th scope="row"><button type="button" aria-pressed={r.id === chosen} onClick={(e) => { e.stopPropagation(); choose() }} onFocus={(e) => { onNear(r.id); onFocus(e) }} onBlur={(e) => { onNear(null); onBlur(e) }}>{shortName(r.name)}</button></th>
                  {bar(r, r.figures.few ? 'grey' : tone)}
                  <td className="pl-rate">{fmtShare(r.rate)}</td><td>{fmtNumber(r.count)}</td>
                </tr>
              )
            })}
            {unplaced.map((r) => <tr key={r.id} className="is-unplaced"><th scope="row"><span>{r.name}</span></th>{bar(r, 'grey')}<td>{fmtShare(r.rate)}</td><td>{fmtNumber(r.count)}</td></tr>)}
          </tbody>
          <tfoot><tr><th scope="row"><span>{total.name}</span></th>{bar(total, tone)}<td className="pl-rate">{fmtShare(total.rate)}</td><td>{fmtNumber(total.count)}</td></tr></tfoot>
        </table>
      </div>
    </section>
  )
}
