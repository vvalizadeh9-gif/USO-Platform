import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { canDecidePlans, canSeeInternalPip } from '../../lib/roles'
import HistoryPage from './HistoryPage'
import MonthPage from './MonthPage'
import { ContractorPage, CoordinatorPage } from './OwnPages'
import PipPage from './PipPage'
import '../../styles/monthly-plan.css'

/**
 * The monthly plan (PIP): next month, this month (?tab=run) and the history
 * (?tab=history); a contractor and a coordinator open on their own numbers.
 *
 * The role checks here decide what is offered, not what is allowed: every
 * endpoint checks the caller again.
 */
export default function MonthlyPlan() {
  const { user } = useAuth()
  const tab = useSearchParams()[0].get('tab')
  const role = user?.role?.name
  if (role === 'Contractor') return <ContractorPage />
  if (tab === 'history' && canSeeInternalPip(user)) return <HistoryPage />
  if (tab === 'run') return <MonthPage canDecide={canDecidePlans(user)} />
  return role === 'Coordinator' ? <CoordinatorPage /> : <PipPage canDecide={canDecidePlans(user)} />
}
