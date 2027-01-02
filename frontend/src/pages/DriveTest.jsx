import { Navigate } from 'react-router-dom'
import NoAccess from '../components/NoAccess'
import { useAuth } from '../context/AuthContext'
import { FEATURE as F, can } from '../lib/access'
import AssignPage from './dtapp/AssignPage'
import AssignmentsPage from './dtapp/AssignmentsPage'
import { assignViews, mayAssign } from './dtapp/assignProcess'
import KeepViews from './dtapp/KeepViews'
import PasteSitesPage from './dtapp/PasteSitesPage'
import HistoryPage from './dtapp/HistoryPage'
import RepeatTestsPage from './dtapp/RepeatTestsPage'
import ReviewPage from './dtapp/ReviewPage'
import { useAddress } from './dtapp/useAddress'

/** Each page is its own permission (Admin › Access). */
const PAGE = { assign: F.DT_ASSIGNMENT, tests: F.DT_REVIEW, history: F.DT_HISTORY }

/** /drive-test: Assign, Review, Repeat drive tests and History (UEP-83, UEP-130). */
export default function DriveTest() {
  const { user } = useAuth()
  const { address, redirect, onView } = useAddress('dt')
  if (redirect) return <Navigate to={redirect} replace />
  const { tab, view, find, late } = address
  if (tab === 'repeat') return can(user, F.DT_ASSIGNMENT) || can(user, F.ASSIGN_ALL_PROVINCES) ? <RepeatTestsPage key={find} find={find} /> : <NoAccess />
  if (!can(user, PAGE[tab])) return <NoAccess />
  if (tab === 'tests') return <ReviewPage key={find} view={view} onView={onView} find={find} late={late} />
  if (tab === 'history') return <HistoryPage key={find} view={view} onView={onView} find={find} />
  const views = { value: view, onChange: onView, options: assignViews() }
  return (
    <KeepViews key={find} id={view}>
      {view === 'history' ? <AssignmentsPage process="dt" views={views} find={find} late={late} />
        : view === 'paste' && mayAssign(user, 'dt') ? <PasteSitesPage process="dt" views={views} />
          : <AssignPage process="dt" views={views} find={find} late={late} />}
    </KeepViews>
  )
}
