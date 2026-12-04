import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import PageFrame from '../../components/PageFrame'
import PageHeader from '../../components/PageHeader'
import { EmptyState } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { canDecidePlans, canSeeInternalPip, canSetAcceptancePlan } from '../../lib/roles'
import { planningPeriod } from '../../lib/shamsi'
import ContractorPlan from './ContractorPlan'
import MonthStepper from './MonthStepper'
import PmPlan from './PmPlan'
import '../../styles/monthly-plan.css'

/**
 * The monthly plan (PIP), which is two screens wearing one name.
 *
 * A contractor sees their own form. Everyone else sees the staff page
 * (PmPlan): Approvals, Plans, History and Internal PIP, and only the PM can
 * decide a plan.
 *
 * The role checks here decide what is offered, not what is allowed. Every
 * endpoint behind this screen re-checks the caller, and each panel below
 * handles the 403 that arrives when this disagrees with the server.
 */
export default function MonthlyPlan() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  if (!isContractor) {
    return (
      <PmPlan
        canDecide={canDecidePlans(user)}
        canSetTarget={canSetAcceptancePlan(user)}
        canSeeInternal={canSeeInternalPip(user)}
      />
    )
  }
  return <ContractorMonthlyPlan />
}

function ContractorMonthlyPlan() {
  // Opens on the month being planned, which is the month *after* this one: a
  // plan is filed during the month before the month it covers. The running
  // month is on the screen as figures (and its revision block), not as the
  // month picked. Not stored: it is a default the picker can change.
  // An Action Center link (?year&month) opens the month it is about.
  const [params] = useSearchParams()
  const [period, setPeriod] = useState(() => {
    const year = Number(params.get('year'))
    const month = Number(params.get('month'))
    return year && month >= 1 && month <= 12 ? { year, month } : planningPeriod()
  })
  const [company, setCompany] = useState(null)

  return (
    <PageFrame
      className="cp-page"
      bar={
        <PageHeader
          title="Monthly plan"
          count={company && <bdi dir="auto">{company}</bdi>}
          actions={<MonthStepper period={period} onChange={setPeriod} />}
        />
      }
    >
      {period ? (
        <ContractorPlan period={period} onCompany={setCompany} />
      ) : (
        // Reached when the browser could not name today's Shamsi month (see
        // lib/shamsi). Asking is better than opening on a month nobody chose.
        <EmptyState title="Pick a month" hint="Choose the Shamsi year and month above." />
      )}
    </PageFrame>
  )
}
