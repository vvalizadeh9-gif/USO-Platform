import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import DriveTestProject from './DriveTestProject'
import DtDashboard from './dashboard/DtDashboard'

/** `/reports/drive-test`. The overview is the UEP-45 dashboard; the
 * Breakdowns and Contractors tabs (`?tab=…`) stay on the existing page. */
export default function DriveTestPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const tab = params.get('tab')
  const views = [
    { key: 'breakdowns', label: 'Breakdowns' },
    ...(own ? [] : [{ key: 'contractors-provinces', label: 'Contractors & provinces' }]),
  ]
  const onView = useCallback((key) => {
    const next = new URLSearchParams(params)
    next.set('tab', key)
    setParams(next)
  }, [params, setParams])
  if (views.some((v) => v.key === tab)) return <DriveTestProject />
  return <DtDashboard views={views} onView={onView} />
}
