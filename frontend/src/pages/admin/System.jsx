import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import AdminPage, { PageWait } from './kit/AdminPage'
import Story from './system/Story'
import Vitals from './system/Vitals'

function Health() {
  const { user } = useAuth()
  const { data, error, reload } = useReads([{ url: '/admin/system-health' }])
  if (!data) return <PageWait error={error} onRetry={reload} />
  return <Vitals health={data[0]} canEdit={can(user, F.SYSTEM_HEALTH, 'edit')} reload={reload} />
}

/** Admin > System: how UEP is doing, the backup, and everything that happened. */
export default function System() {
  const { user } = useAuth()
  return (
    <AdminPage title="System">
      <div className="adm-place">
        {can(user, F.SYSTEM_HEALTH) && <Health />}
        {can(user, F.AUDIT_LOG) && <Story seesActivity={can(user, F.USER_ACTIVITY)} />}
      </div>
    </AdminPage>
  )
}
