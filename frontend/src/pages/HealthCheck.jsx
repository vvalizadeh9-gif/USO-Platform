import { Navigate } from 'react-router-dom'
import NoAccess from '../components/NoAccess'
import { useAuth } from '../context/AuthContext'
import { FEATURE as F, can } from '../lib/access'
import AssignPage from './dtapp/AssignPage'
import { assignViews, mayAssign, mayMove } from './dtapp/assignProcess'
import PasteSitesPage from './dtapp/PasteSitesPage'
import AssignmentsPage from './dtapp/AssignmentsPage'
import KeepViews from './dtapp/KeepViews'
import MovePage from './dtapp/MovePage'
import ProblematicPage from './dtapp/ProblematicPage'
import ResultsPage from './dtapp/ResultsPage'
import { useAddress } from './dtapp/useAddress'

/** Each page is its own permission (Admin › Access). */
const PAGE = { assign: F.HC_ASSIGN, checks: F.HC_RESULTS, remediation: F.HC_PROBLEMATIC }

/** /health-check: Assign with its history, Results, and the Problematic basket (UEP-83). */
export default function HealthCheck() {
  const { user } = useAuth()
  const { address, redirect, onView, onBatch } = useAddress('hc')
  if (redirect) return <Navigate to={redirect} replace />
  const { tab, view, find, late, batch } = address
  if (!can(user, PAGE[tab])) return <NoAccess />
  if (tab === 'checks') return <ResultsPage key={find} view={view} onView={onView} find={find} late={late} batchId={batch} onBatch={onBatch} />
  if (tab === 'remediation') return <ProblematicPage key={find} view={view} onView={onView} find={find} late={late} />
  const views = { value: view, onChange: onView, options: assignViews(user, 'hc') }
  return (
    <KeepViews key={find} id={view}>
      {view === 'history' ? <AssignmentsPage process="hc" views={views} find={find} late={late} />
        : view === 'paste' && mayAssign(user, 'hc') ? <PasteSitesPage process="hc" views={views} />
          : view === 'move' && mayMove(user) ? <MovePage process="hc" views={views} find={find} late={late} />
            : <AssignPage process="hc" views={views} find={find} late={late} />}
    </KeepViews>
  )
}
