import { useAuth } from '../../context/AuthContext'
import api from '../../api/client'
import { FEATURE as F, can } from '../../lib/access'
import NoAccess from '../../components/NoAccess'
import KeepViews from './KeepViews'
import ResultsPage from './ResultsPage'
import { seesProblems } from './fixes/fixWords'
import ProblemsPage, { IN_VIEW, ResolvedPage } from './fixes/ProblemsPage'
import { useLoad } from './useLoad'

const NAMES = { decide: 'To review', yours: 'Waiting for you', teams: 'With fix teams', moved: 'Moved 3+', done: 'History', fixed: 'Resolved' }
/** Beside two other boxes on a small screen; the whole name stays for who listens. */
const SHORT = { yours: 'For you', teams: 'With teams' }
/** Which page a view belongs to: the contractors' results, or the problems. */
const OF_RESULTS = new Set(['decide', 'done'])

const loadOpen = () => api.get('/hc/queues/remediations').then((r) => r.data)
const nothing = () => Promise.resolve(null)

/**
 * Health check review: what contractors sent, and every site with a problem
 * until it is fixed (UEP-130). The problems are for the PM and the coordinator
 * chosen in Admin alone.
 *
 * @param {{ view: string, onView: Function, find: string, late: boolean, batchId: number | null, onBatch: Function }} props
 */
export default function CheckReview({ view, onView, find, late, batchId, onBatch }) {
  const { user } = useAuth()
  const isStaff = can(user, F.HC_RESULTS)
  const isController = seesProblems(user)
  const open = useLoad(isController ? loadOpen : nothing, String(isController), { memo: isController ? 'dt:problems' : undefined })
  const allowed = Object.keys(NAMES).filter((key) => (OF_RESULTS.has(key) ? isStaff : isController))
  if (!allowed.length || (!allowed.includes(view) && view !== 'decide')) return <NoAccess />
  const shown = allowed.includes(view) ? view : allowed[0]
  const countOf = (key) => (IN_VIEW[key] && open.data ? open.data.filter(IN_VIEW[key]).length : null)
  const views = {
    value: shown,
    onChange: onView,
    options: allowed.map((key) => ({ value: key, label: countOf(key) == null ? NAMES[key] : <><span className={SHORT[key] && 'fx-name'} data-short={SHORT[key]}>{NAMES[key]}</span> <span className="fx-count">{countOf(key)}</span></> })),
  }
  return (
    <KeepViews id={OF_RESULTS.has(shown) ? 'results' : shown}>
      {OF_RESULTS.has(shown) ? <ResultsPage view={shown} views={views} find={find} late={late} batchId={batchId} onBatch={onBatch} onSent={open.reload} />
        : shown === 'fixed' ? <ResolvedPage views={views} find={find} />
          : <ProblemsPage key={shown} view={shown} views={views} list={open} find={find} late={late} />}
    </KeepViews>
  )
}
