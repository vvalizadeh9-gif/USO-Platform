import { Navigate } from 'react-router-dom'
import NoAccess from '../components/NoAccess'
import { useAuth } from '../context/AuthContext'
import { FEATURE as F, can } from '../lib/access'
import AssignPage from './dtapp/AssignPage'
import HcAssignmentsPage from './dtapp/HcAssignmentsPage'
import KeepViews from './dtapp/KeepViews'
import ProblematicPage from './dtapp/ProblematicPage'
import ResultsPage from './dtapp/ResultsPage'
import { useAddress } from './dtapp/useAddress'

/** Each page is its own permission (Admin › Access). */
const PAGE = { assign: F.HC_ASSIGN, checks: F.HC_RESULTS, remediation: F.HC_PROBLEMATIC }

const ASSIGN_VIEWS = [{ value: '', label: 'To assign' }, { value: 'history', label: 'Assignment history' }]

/** /health-check: Assign with its history, Results, and the Problematic basket (UEP-83). */
export default function HealthCheck() {
  const { user } = useAuth()
  const { address, redirect, onView, onBatch } = useAddress('hc')
  if (redirect) return <Navigate to={redirect} replace />
  const { tab, view, find, late, batch } = address
  if (!can(user, PAGE[tab])) return <NoAccess />
  if (tab === 'checks') return <ResultsPage key={find} view={view} onView={onView} find={find} late={late} batchId={batch} onBatch={onBatch} />
  if (tab === 'remediation') return <ProblematicPage key={find} view={view} onView={onView} find={find} late={late} />
  const views = { value: view, onChange: onView, options: ASSIGN_VIEWS }
  return (
    <KeepViews key={find} id={view}>
      {view === 'history' ? <HcAssignmentsPage views={views} find={find} late={late} /> : <AssignPage process="hc" views={views} find={find} late={late} />}
    </KeepViews>
  )
}
