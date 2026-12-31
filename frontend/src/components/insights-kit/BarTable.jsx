import Glyph from './Glyph'
import { fmtCount } from './format'
import { nextSort } from './tableSort'

/**
 * A table of names with one bar per number (UEP-76, UEP-78): the titles and
 * the Total stay in view, only the rows scroll. A title sorts.
 *
 * @param {{ label: string, nameTitle: string, columns: { key: string, name: string, unit?: string }[],
 *   totals: object, sort: { key: string, dir: number }, onSort: (sort: object) => void }} props
 *   children: the body's rows, each a `th` and one `BarCell` per column.
 */
export default function BarTable({ label, nameTitle, columns, totals, sort, onSort, className = '', children }) {
  const head = (key, name, unit) => <SortHead key={key} name={name} unit={unit} column={key} sort={sort} onSort={onSort} />
  return (
    <div className={`ik-table ${className}`.trim()} tabIndex={0} role="group" aria-label={label}>
      <table>
        <thead>
          <tr>
            {head('name', nameTitle)}
            {columns.map(({ key, name, unit }) => head(key, name, unit))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
        {totals && (
          <tfoot>
            <tr>
              <th scope="row"><b className="ik-table-name">Total</b></th>
              {columns.map(({ key }) => <td key={key}><span className="ik-held"><s /><b>{fmtCount(totals[key])}</b></span></td>)}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

function SortHead({ name, unit, column, sort, onSort }) {
  const on = sort.key === column
  const way = on && (sort.dir < 0 ? 'descending' : 'ascending')
  return (
    <th scope="col" aria-sort={way || 'none'}>
      <button type="button" onClick={() => onSort(nextSort(sort, column))}>
        {name}{unit && <small>{unit}</small>}
        <span className={`ik-way${way ? ` is-${way}` : ''}`}><Glyph name="chevron" size={14} /></span>
      </button>
    </th>
  )
}

/** One number and its bar, as long as its share of the largest. `parts`
 * splits the bar by state: `[{ mark, n }]`. */
export function BarCell({ value, most, parts, ...button }) {
  if (!value) return <td><span className="ik-held is-nil"><s /><b>0</b></span></td>
  return (
    <td>
      <button type="button" className="ik-held" {...button}>
        <s>
          <u style={{ width: `${(value / most) * 100}%` }}>
            {parts.map(({ mark, n }) => <i key={mark} className={`is-${mark}`} style={{ flexGrow: n }} />)}
          </u>
        </s>
        <b>{fmtCount(value)}</b>
      </button>
    </td>
  )
}
