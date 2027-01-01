import WordSwitch from '../../components/insights-kit/WordSwitch'
import { billion, dayText, kindName, noteOf, scopeText } from './model'

const EMPTY = {
  due: 'Everything that became due this month is already in IFS.',
  earlier: 'Nothing is left from earlier months.',
  issued: 'IFS has no PO yet for the work of this month.',
}
const TONES = { new: 'is-new', partly: 'is-partly', check: 'is-check', issued: 'is-issued' }

function TowerCell({ job, towers, onTower }) {
  if (job.tower && !job.notes.includes('tower')) return job.tower
  return (
    <select className={`po-pick${job.tower ? '' : ' is-missing'}`} aria-label={`Tower type of ${job.site}`} value={job.tower ?? ''} onClick={(e) => e.stopPropagation()} onChange={(e) => onTower(job.site, e.target.value)}>
      <option value="" disabled>Choose</option>
      {towers.map((t) => <option key={t}>{t}</option>)}
    </select>
  )
}

/** The POs of the month, one row each. A row opens the calculation. */
export default function DueCard({ jobs, lists, list, onList, month, towers, onTower, onOpen, tools }) {
  const options = [
    { value: 'due', label: `${month} ${lists.due.length}` },
    { value: 'earlier', label: `Earlier months ${lists.earlier.length}` },
    { value: 'issued', label: `Already in IFS ${lists.issued.length}` },
  ]
  return (
    <section className="ik-card po-due" aria-label="POs">
      <header>
        <WordSwitch label="List" options={options} value={list} onChange={onList} small />
        {tools && <div className="ik-tools">{tools}</div>}
      </header>
      {jobs.length === 0 ? <p className="ik-note">{EMPTY[list]}</p> : (
        <div className="po-scroll" tabIndex={0} role="region" aria-label="List of POs">
          <table className="po-table">
            <thead><tr><th>Site</th><th>Group</th><th>To buy</th><th>Contractor</th><th>Tower</th><th>Cat.</th><th className="is-num">Amount, bn</th><th>In IFS</th></tr></thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.key} onClick={() => onOpen(job.key)}>
                  <td><button type="button" className="po-site" title={`${job.province}, ${job.event} on ${dayText(job.day)}`}>{job.site}</button></td>
                  <td>{kindName(job.kind)}</td>
                  <td>{scopeText(job.left.length ? job.left : job.scopes)}</td>
                  <td className="is-long" title={job.supplier}>{job.supplier}</td>
                  <td><TowerCell job={job} towers={towers} onTower={onTower} /></td>
                  <td>{job.category ?? <span className="po-miss">None</span>}</td>
                  <td className="is-num">{list === 'issued' ? billion(job.bought.reduce((sum, b) => sum + b.amount, 0)) : job.amount == null ? <span className="po-miss">No {job.missing.join(', ')}</span> : job.status === 'check' ? <span className="po-miss">Check first</span> : <b>{billion(job.amount)}</b>}</td>
                  <td><span className="po-note" title={noteOf(job)}><i className={`po-dot ${TONES[job.status]}`} aria-hidden="true" />{noteOf(job)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
