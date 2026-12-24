import { useState } from 'react'
import { beforeText, byPlace, captionOf, isEmpty, moveOf, periodText, spokenOf, valueText, workOf } from '../../../pages/insights/ranking/model'
import Run from '../../kit/Run'
import Symbol from '../../kit/Symbol'
import { Empty } from '../../shell/States'

const COLUMNS = [['qty', 'Quantity'], ['pct', 'Share'], ['grade', 'Grade']]
const MOVE_CLASS = { up: 'pn-up', down: 'pn-late' }

function Person({ row, data, sort, onOpen }) {
  const move = moveOf(row, data)
  return (
    <tr>
      <th scope="row">
        <button type="button" aria-label={`${row.name}. ${spokenOf(row, data)}`} onClick={() => onOpen(row.name)}>
          <em>{row.places[sort] ?? '–'}</em>
          <span><span dir="auto">{row.name}</span>{move && <small className={MOVE_CLASS[move.tone]}>{move.text}</small>}</span>
        </button>
      </th>
      <td>{valueText(row, 'qty')}</td><td>{valueText(row, 'pct')}</td>
      <td><b className={`pn-grade${row.grade ? ` is-${row.grade}` : ''}`}>{valueText(row, 'grade')}</b></td>
    </tr>
  )
}

/** One league as a table, in the order of the pressed column. */
export function LeaguePage({ data, rows, league, onOpen, onHelp }) {
  const [sort, setSort] = useState('grade'), before = beforeText(data)
  if (isEmpty(rows)) return <div className="pn-fit"><section className="pn-card pn-grow is-middle"><Empty title="Nothing to rank yet">No {workOf(data).label} work to count: {periodText(data)}.</Empty></section></div>
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-long">
        <p className="pn-hint">Quantity: {captionOf(data, 'qty')}. Share: {captionOf(data, 'pct')}.{before && ` Places compared with ${before}.`}</p>
        <Run label={`${league.label}, in order`}>
          <table className="pn-ranks" aria-label={league.label}>
            <thead><tr>
              <th scope="col">Name</th>
              {COLUMNS.map(([key, word]) => <th key={key} scope="col" aria-sort={sort === key ? 'descending' : 'none'}><button type="button" onClick={() => setSort(key)}>{word}</button></th>)}
            </tr></thead>
            <tbody>{byPlace(rows, sort).map((row) => <Person key={row.name} row={row} data={data} sort={sort} onOpen={onOpen} />)}</tbody>
          </table>
        </Run>
        <button type="button" className="pn-guide" onClick={onHelp}><Symbol name="info" size={20} />How the grade works</button>
      </section>
    </div>
  )
}
