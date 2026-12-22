import { Navigate } from 'react-router-dom'
import AssignPage from './dtapp/AssignPage'
import ProblematicPage from './dtapp/ProblematicPage'
import ResultsPage from './dtapp/ResultsPage'
import { useAddress } from './dtapp/useAddress'

/** /health-check: Assign, Results, and the Problematic basket (UEP-83). */
export default function HealthCheck() {
  const { address, redirect, onView, onBatch } = useAddress('hc')
  if (redirect) return <Navigate to={redirect} replace />
  const { tab, view, find, late, batch } = address
  if (tab === 'checks') return <ResultsPage key={find} view={view} onView={onView} find={find} late={late} batchId={batch} onBatch={onBatch} />
  if (tab === 'remediation') return <ProblematicPage key={find} view={view} onView={onView} find={find} late={late} />
  return <AssignPage key={find} process="hc" find={find} late={late} />
}
