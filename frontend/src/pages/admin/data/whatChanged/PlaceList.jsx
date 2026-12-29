import { useMemo, useState } from 'react'
import Glyph from '../../../../components/insights-kit/Glyph'
import ProvinceCell from '../../../../components/ProvinceCell'
import { provinceName } from '../../../../lib/provinceNames'
import { Quiet } from '../../kit/parts'
import { ChangeLines, States, statesOf } from './ChangeLines'
import { groupPlaces, sortPlaces } from './model'

const PAGE = 100
const COLUMNS = {
  site: [['site_code', 'Site'], ['province', 'Province']],
  village: [['village_name', 'Village'], ['village_code', 'Village ID'], ['site_code', 'Site'], ['province', 'Province']],
}
const read = (key) => (place) => (key === 'province' ? provinceName(place.province) : place[key]) ?? ''

/** A column that sorts: A to Z, then Z to A, then the order of the changes again. */
function SortHead({ id, name, sort, onSort }) {
  const way = sort?.key === id ? sort.dir : 0
  const next = { 0: { key: id, dir: 1 }, 1: { key: id, dir: -1 }, '-1': null }[way]
  return (
    <th scope="col" aria-sort={{ 0: 'none', 1: 'ascending', '-1': 'descending' }[way]}>
      <button type="button" onClick={() => onSort(next)}>{name}{way !== 0 && <Glyph name="chevron" size={12} />}</button>
    </th>
  )
}

function Row({ row: { place, changes }, columns, hasNotes, onOpen }) {
  const [[first], ...rest] = columns
  return (
    <tr onClick={onOpen}>
      <th scope="row"><button type="button" onClick={(e) => { e.stopPropagation(); onOpen() }}>{place[first]}</button></th>
      {rest.map(([key]) => <td key={key}>{key === 'province' ? <ProvinceCell name={place.province} /> : place[key]}</td>)}
      <td className="wc-what"><ChangeLines changes={changes} /></td>
      {hasNotes && <td className="wc-note"><States changes={changes} /></td>}
    </tr>
  )
}

/** One row for each site or village that changed. */
export default function PlaceList({ changes, entity, onOpen, onClear }) {
  const [shown, setShown] = useState(PAGE)
  const [sort, setSort] = useState(null)
  const places = useMemo(() => groupPlaces(changes), [changes])
  const rows = useMemo(() => (sort ? sortPlaces(places, read(sort.key), sort.dir) : places), [places, sort])
  const hasNotes = useMemo(() => places.some((p) => statesOf(p.changes).length > 0), [places])
  const columns = COLUMNS[entity]
  if (!rows.length) return <div className="wc-empty"><p>No {entity} matches.</p><Quiet onClick={onClear}>Show all changes</Quiet></div>
  return (
    <>
      <table className={`wc-table is-${entity}`}>
        <thead><tr>{columns.map(([key, name]) => <SortHead key={key} id={key} name={name} sort={sort} onSort={setSort} />)}<th scope="col" className="wc-what"><span className="wc-lines-head"><span>Change</span><span>From</span><span>To</span></span></th>{hasNotes && <th scope="col" className="wc-note"><span className="sr-only">Note</span></th>}</tr></thead>
        <tbody>{rows.slice(0, shown).map((row) => <Row key={row.key} row={row} columns={columns} hasNotes={hasNotes} onOpen={() => onOpen(row.place)} />)}</tbody>
      </table>
      {rows.length > shown && <Quiet onClick={() => setShown(shown + PAGE)}><Glyph name="plus" size={16} />Show more</Quiet>}
    </>
  )
}
