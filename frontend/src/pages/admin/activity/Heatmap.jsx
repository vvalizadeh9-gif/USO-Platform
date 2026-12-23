import { formatNumber } from '../../../lib/numbers'
import { roleLabel } from '../../../lib/roles'
import { cellLevel } from './model'

/** Days named above the grid, at most this many. */
const NAMED_DAYS = 10

/** One row per person, one square per day: the darker, the more they did.
 * Squares keep a 24px target (WCAG 2.5.8); a long range scrolls sideways. */
export default function Heatmap({ data, picked, onPick }) {
  const every = Math.ceil(data.days.length / NAMED_DAYS)
  const columns = `minmax(200px, 280px) repeat(${data.days.length}, minmax(24px, 1fr)) 64px`
  return (
    <div className="ua-days" role="group" aria-label="Actions per person per day" style={{ '--columns': columns }}>
      <div className="is-head" aria-hidden="true">
        <span>{data.days.length > 1 ? `${data.days[0].shamsi} to ${data.days.at(-1).shamsi}` : data.days[0]?.shamsi}</span>
        {data.days.map((day, i) => <span key={day.date} title={day.shamsi}>{i % every === 0 && day.shamsi.split(' ')[0]}</span>)}
        <span>Total</span>
      </div>
      {data.rows.map((row) => (
        <div key={row.user_id}>
          <span title={`${row.name}, ${roleLabel(row.role)}`}><b><bdi>{row.name}</bdi></b> {roleLabel(row.role)}</span>
          {row.cells.map((value, i) => {
            const day = data.days[i]
            const on = picked?.user === row.user_id && picked?.day === day.date
            return (
              <button key={day.date} type="button" className={`is-${cellLevel(value, data.max_cell)}`} title={`${day.shamsi}: ${value}`}
                aria-label={`${row.name}, ${day.shamsi}: ${value} actions`} aria-pressed={on} onClick={() => onPick(on ? null : { user: row.user_id, day: day.date })} />
            )
          })}
          <b>{formatNumber(row.total)}</b>
        </div>
      ))}
    </div>
  )
}
