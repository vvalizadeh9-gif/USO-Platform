import { Navigate } from 'react-router-dom'
import NoAccess from '../components/NoAccess'
import { useAuth } from '../context/AuthContext'
import { FEATURE as F, can } from '../lib/access'
import AssignPage from './dtapp/AssignPage'
import { assignViews, mayAssign } from './dtapp/assignProcess'
import PasteSitesPage from './dtapp/PasteSitesPage'
import AssignmentsPage from './dtapp/AssignmentsPage'
import KeepViews from './dtapp/KeepViews'
import CheckReview from './dtapp/CheckReview'
import { useAddress } from './dtapp/useAddress'

/** /health-check: Assignment with its history, and Review with the problem sites (UEP-130). */
export default function HealthCheck() {
  const { user } = useAuth()
  const { address, redirect, onView, onBatch } = useAddress('hc')
  if (redirect) return <Navigate to={redirect} replace />
  const { tab, view, find, late, batch } = address
  if (tab === 'checks') return <CheckReview key={find} view={view} onView={onView} find={find} late={late} batchId={batch} onBatch={onBatch} />
  if (!can(user, F.HC_ASSIGN)) return <NoAccess />
  const views = { value: view, onChange: onView, options: assignViews() }
  return (
    <KeepViews key={find} id={view}>
      {view === 'history' ? <AssignmentsPage process="hc" views={views} find={find} late={late} />
        : view === 'paste' && mayAssign(user, 'hc') ? <PasteSitesPage process="hc" views={views} />
          : <AssignPage process="hc" views={views} find={find} late={late} />}
    </KeepViews>
  )
}
