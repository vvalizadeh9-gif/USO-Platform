import { billion, dayText, scopeText } from './model'

const Order = ({ part }) => <><span>{part.orders.join(', ')}</span><small>{dayText(part.day)}, {billion(part.amount)} bn</small></>

/** Scopes that IFS has as fully ordered more than once. */
export default function RepeatsCard({ repeats }) {
  const total = repeats.reduce((sum, r) => sum + r.amount, 0), invoiced = repeats.reduce((sum, r) => sum + r.invoiced, 0)
  return (
    <section className="ik-card po-due" aria-labelledby="po-twice">
      <header>
        <div>
          <h2 id="po-twice">{billion(total)} bn rial looks ordered twice</h2>
          <p>{repeats.length} cases since Farvardin 1405. {billion(total - invoiced)} bn is not invoiced yet. Check each one before you stop it: an older order may have been replaced.</p>
        </div>
      </header>
      <div className="po-scroll" tabIndex={0} role="region" aria-label="List of repeated orders">
        <table className="po-table is-tall">
          <thead><tr><th>Site</th><th>What</th><th>Contractor</th><th>First order</th><th>Ordered again</th><th className="is-num">Again, bn</th><th className="is-num">Of it invoiced, bn</th></tr></thead>
          <tbody>
            {repeats.map((r) => (
              <tr key={`${r.site}${r.scope}`}>
                <td><b>{r.site}</b></td>
                <td>{scopeText(r.scope.split('+'))}</td>
                <td className="is-long" title={r.suppliers.join(', then ')}>{r.suppliers.join(', then ')}</td>
                <td className="is-two"><Order part={r.first} /></td>
                <td className="is-two"><Order part={r.again} /></td>
                <td className="is-num"><b>{billion(r.amount)}</b></td>
                <td className={`is-num${r.invoiced ? ' po-miss' : ''}`}>{billion(r.invoiced)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
