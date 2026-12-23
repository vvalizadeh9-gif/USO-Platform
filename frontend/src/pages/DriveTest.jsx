import { Navigate } from 'react-router-dom'
import AssignPage from './dtapp/AssignPage'
import HistoryPage from './dtapp/HistoryPage'
import ReviewPage from './dtapp/ReviewPage'
import { useAddress } from './dtapp/useAddress'

/** /drive-test: Assign, Review and History (UEP-83). */
export default function DriveTest() {
  const { address, redirect, onView } = useAddress('dt')
  if (redirect) return <Navigate to={redirect} replace />
  const { tab, view, find, late } = address
  if (tab === 'tests') return <ReviewPage key={find} view={view} onView={onView} find={find} late={late} />
  if (tab === 'history') return <HistoryPage key={find} view={view} onView={onView} find={find} />
  return <AssignPage key={find} process="dt" find={find} late={late} />
}
