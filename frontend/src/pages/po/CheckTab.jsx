import { useMemo } from 'react'
import Icon from '../../components/Icon'
import CountUp from '../../components/insights/CountUp'
import { checked, dayText, sumOf, towerName, typeOf } from './model'

const MOVING = 12 // rows that arrive one after the other; the rest come with the last one
const STEP_MS = 35

function List({ tone, title, text, rows, tools, onRest }) {
  return (
    <section className={`ik-card po-result is-${tone}`} aria-label={title}>
      <header>
        <i className="po-stamp" aria-hidden="true"><Icon name={tone === 'free' ? 'tick' : 'warning'} size={18} /></i>
        <div><h2><CountUp value={rows.length} /> {title}</h2><p>{text}</p></div>
        {tools && <div className="ik-tools">{tools}</div>}
      </header>
      {rows.length > 0 && (
        <div className="po-scroll">
          <table>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className="is-new" style={{ animationDelay: `${Math.min(i, MOVING) * STEP_MS}ms` }}>
                  <th scope="row">{r.site}</th>
                  <td>{typeOf(r.type).name}</td>
                  {tone === 'free'
                    ? <><td>{r.province}</td><td>{towerName(r.tower)}</td><td className="is-long" title={r.contractor}>{r.contractor}</td><td>{r.category}</td><td className="is-num">{r.amount.toLocaleString('en-US')}</td></>
                    : <td className="is-long" title={r.orders.map((o) => o.supplier).join(', ')}>PO {r.orders.flatMap((o) => o.orders).join(', ')}<small>{dayText(r.orders[r.orders.length - 1].day)}, {r.orders[r.orders.length - 1].supplier}</small>{r.rest && <button type="button" className="po-rest" onClick={() => onRest(r.id, r.rest)}>Only a part is ordered. Issue the rest as {typeOf(r.rest).name}</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/** The confirmed request against IFS: a PO is there, or it is not. */
export default function CheckTab({ data, rows, confirmed, exporting, onExport, onRest, onBack }) {
  const all = useMemo(() => (confirmed ? checked(rows, data) : []), [confirmed, rows, data])
  const free = all.filter((r) => !r.orders.length), found = all.filter((r) => r.orders.length)
  if (!confirmed) {
    return (
      <section className="ik-card po-wait">
        <i className="po-stamp" aria-hidden="true"><Icon name="search" size={22} /></i>
        <h2>Confirm a request first</h2>
        <p>Then UEP looks in IFS for a PO of the same work on every site.</p>
        <button type="button" className="ik-main-button" onClick={onBack}>Go to the request</button>
      </section>
    )
  }
  return (
    <>
      <section className="ik-card po-answer" aria-label="Result">
        <div><span>Amount of the new POs</span><strong><CountUp value={sumOf(free)} /></strong><em>IRR</em></div>
        <i className="po-stack" aria-hidden="true"><u className="is-free" style={{ flexGrow: free.length }} /><u className="is-found" style={{ flexGrow: found.length }} /></i>
        <p>Checked against the IFS file of {dayText(data.ifs_day)}.</p>
      </section>
      <div className="po-results">
        <List tone="free" title="with no PO in IFS" text="Ready to issue." rows={free} tools={free.length > 0 && (
          <button type="button" className="ik-main-button" aria-busy={exporting} onClick={() => onExport(free)}><Icon name="download" size={16} />Export {free.length} {free.length === 1 ? 'PO' : 'POs'}</button>
        )} />
        <List tone="found" title="with a PO in IFS" text={found.length ? 'Left out of the amount and the file.' : 'Nothing would be ordered twice.'} rows={found} onRest={onRest} />
      </div>
    </>
  )
}
