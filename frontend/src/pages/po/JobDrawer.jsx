import DetailsDrawer from '../../components/insights-kit/DetailsDrawer'
import { SCOPES, checkOf, dayText, isReady, kindName, linesOf, noteOf, rialText, scopeText } from './model'

const PERCENT = 100

function Steps({ job, data }) {
  if (job.kind === 'ti_update') {
    return <p className="po-say">25% of the site price of {data.year}, minus the TI part that was paid in the {data.year - 1} order.</p>
  }
  const site = data.towers[job.tower][job.category]
  const rows = [
    [`Site price, tower ${job.tower}, category ${job.category}`, rialText(site)],
    [`Region factor, ${job.province}`, `× ${job.factor}`],
    [`Share of ${scopeText(job.left.length ? job.left : job.scopes)}`, `× ${Math.round(job.share * PERCENT)}%`],
    job.bonus && ['No advance payment', `+ ${Math.round(data.bonus * PERCENT)}%`],
  ].filter(Boolean)
  return <dl className="po-steps">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
}

/** One PO: how the amount is made, its IFS lines, and what IFS has for these scopes. */
export default function JobDrawer({ job, data, onClose }) {
  const open = job.status !== 'issued'
  return (
    <DetailsDrawer path={[{ key: job.key, name: `${job.site}, ${kindName(job.kind)}` }]} onStep={() => {}} onClose={onClose} className="po-drawer"
      summary={`${job.supplier}. ${job.event} on ${dayText(job.day)}, ${job.province}.`}>
      <section>
        <h3>In IFS</h3>
        {job.bought.length === 0 ? <p className="po-say">{noteOf(job)}. IFS has no order for {scopeText(job.scopes)} of this site.</p> : job.bought.map((b) => (
          <p key={`${b.orders}${b.scopes}`} className="po-order">
            <b>{b.scopes.map((s) => SCOPES[s]).join(', ')}{b.type === 'delta' ? ' (update)' : ''}</b><span>{rialText(b.amount)}</span>
            <small>Order {b.orders.join(', ')}, {dayText(b.day)}, {b.supplier}{b.percent < PERCENT ? `, ${b.percent}% of its milestones` : ''}</small>
          </p>
        ))}
        {checkOf(job) && <p className="po-warn">{checkOf(job)}</p>}
      </section>
      {open && (
        <section>
          <h3>Amount</h3>
          {job.amount == null ? <p className="po-say">Choose the {job.missing.join(' and ')} to see the amount.</p> : (
            <>
              <Steps job={job} data={data} />
              <p className="po-sum"><b>{isReady(job) ? 'To issue' : 'Full price, to check'}</b><b>{rialText(job.amount)} rial</b></p>
            </>
          )}
        </section>
      )}
      {isReady(job) && (
        <section>
          <h3>PO lines</h3>
          <ol className="po-lines">{linesOf(job, data.paid).map((l) => <li key={l.text}><span>{l.text}</span><b>{rialText(l.amount)}</b></li>)}</ol>
        </section>
      )}
    </DetailsDrawer>
  )
}
