import InsightsCard from '../../../components/insights-kit/InsightsCard'
import { fmtCount } from '../../../components/insights-kit/format'

/** Why sites are problematic and how long they wait for it. A circle's area is
 * the number, and a darker one has waited longer. A row opens its sites. */
export default function ReasonsCard({ table: { bands, rows, old, total }, unit, past, onOpen }) {
  const beside = (
    <p className="db-grew">
      {past && <span className="ik-tag">Now</span>} {total > 0 && <><b>{fmtCount(old)} of {fmtCount(total)}</b> have waited over 2 months</>}
    </p>
  )
  return (
    <InsightsCard area="reasons" title="Why problematic, and for how long" beside={beside}>
      {!rows.length ? <p className="ik-note">No problematic sites</p> : (
        <table className="db-reasons" style={{ '--n': bands.length }}>
          <thead>
            <tr>
              <th scope="col">Reason</th>
              <th scope="col">{unit === 'villages' ? 'Villages' : 'Sites'}</th>
              {bands.map((band) => <th key={band.key} scope="col">{band.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">
                  <button type="button" title={row.name} aria-label={`${row.name}, ${fmtCount(row.n)} ${unit}. Show details`} onClick={() => onOpen(row.key)}>
                    <span>{row.name}</span><u aria-hidden="true"><i style={{ width: `${row.width}%` }} /></u>
                  </button>
                </th>
                <td><b>{fmtCount(row.n)}</b></td>
                {row.cells.map((cell) => (
                  <td key={cell.key} className={cell.n ? undefined : 'is-none'}>
                    {cell.n > 0 && <i className={`is-${cell.tone}`} style={{ '--size': cell.size }} aria-hidden="true" />}<b>{fmtCount(cell.n)}</b>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </InsightsCard>
  )
}
