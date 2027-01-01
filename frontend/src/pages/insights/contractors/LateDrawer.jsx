import { Link } from 'react-router-dom'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import { BANDS, nameOf } from './model'

/** The waiting work of one contractor at one step: how long, and which. */
export default function LateDrawer({ data, step, id, onClose }) {
  const row = data.steps[step.key].rows.find((r) => r.id === id)
  const name = nameOf(data, id)
  const most = Math.max(1, ...row.bands)
  const what = step.key === 'dt' ? 'sites' : 'villages'
  return (
    <DetailsDrawer className="is-calm cp-drawer" path={[{ key: `${step.key}-${id}`, name }]} onStep={() => {}} onClose={onClose}
      summary={`${step.title}: ${row.late} of ${row.waiting} waiting ${what} are over ${data.late_after} days`}>
      <div className="cp-bands">
        {BANDS.map((label, i) => (
          <div key={label} className={i > 1 ? 'is-late' : undefined}>
            <b>{row.bands[i]}</b>
            <i style={{ height: `${(row.bands[i] / most) * 96}px` }} />
            <small>{label}</small>
          </div>
        ))}
      </div>
      {row.undated > 0 && <p className="cp-note">{row.undated} have no start date, so they have no age.</p>}
      {row.oldest.length > 0 && (
        <table className="cp-list">
          <thead><tr><th>Site</th>{step.key !== 'dt' && <th>Village</th>}<th>Waiting</th></tr></thead>
          <tbody>
            {row.oldest.map((item, i) => (
              <tr key={`${item.work_item_id}-${i}`}>
                <td><Link to={`/explorer/sites/${item.work_item_id}`}>{item.site_code}</Link></td>
                {step.key !== 'dt' && <td><bdi>{item.village ?? 'No name'}</bdi></td>}
                <td className={item.days > data.late_after ? 'is-late' : undefined}>{item.days == null ? 'No date' : `${item.days} days`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {row.waiting > row.oldest.length && <p className="cp-note">The oldest {row.oldest.length} of {row.waiting}.</p>}
    </DetailsDrawer>
  )
}
