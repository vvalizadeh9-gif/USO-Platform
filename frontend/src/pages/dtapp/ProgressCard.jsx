import api from '../../api/client'
import GrowBar from '../../components/work-kit/GrowBar'
import WorkCard from '../../components/work-kit/WorkCard'
import { formatNumber } from '../../lib/numbers'
import { PROCESS } from './assignProcess'
import { Fa } from './cells'
import { useLoad } from './useLoad'

const byLoad = (a, b) => b.open - a.open || a.name.localeCompare(b.name)
const loadSummary = () => api.get('/drive-test/pipeline/summary').then((r) => r.data)
const loadOwner = () => api.get('/assignment-owner/name').then((r) => r.data)

function Bars({ label, rows }) {
  const most = Math.max(1, ...rows.map((row) => row.count))
  return (
    <ul className="dta-bars" aria-label={label}>
      {rows.map((row) => (
        <li key={row.key}>
          <span>{row.name}</span>
          <span className="dta-lane"><GrowBar className={row.tone} value={(row.count / most) * 100} /></span>
          <b>{formatNumber(row.count)}</b>
        </li>
      ))}
    </ul>
  )
}

/** Beside an Assign list, for somebody who does not assign: where the sites of
 * their provinces are, who holds them, and who assigns (UEP-114). */
export default function ProgressCard({ process, contractors }) {
  const { steps } = PROCESS[process]
  const summary = useLoad(loadSummary, 'progress')
  const owner = useLoad(loadOwner, 'owner')
  const parts = steps.map(([key, name], i) => ({ key, name, count: summary.data?.[key]?.count ?? 0, tone: i === 0 ? 'is-new' : '' }))
  const holders = [...contractors].filter((c) => c.open > 0).sort(byLoad).map((c) => ({ key: c.contractor_id, name: <Fa>{c.name}</Fa>, count: c.open }))
  return (
    <WorkCard label="Progress" className="dta-act"
      head={<header className="dta-head"><h2>Progress</h2><span className="dta-quiet is-end">Sites in your provinces</span></header>}
      foot={owner.data && <p className="dta-who-assigns"><span>Assigns in all provinces</span><b>{owner.data.full_name ?? 'The PM'}</b></p>}>
      <div className="dta-prog" tabIndex={0} role="region" aria-label="Progress of the sites">
        <Bars label="Steps" rows={parts} />
        {holders.length > 0 && <><h3>With contractors now</h3><Bars label="With contractors now" rows={holders} /></>}
      </div>
    </WorkCard>
  )
}
