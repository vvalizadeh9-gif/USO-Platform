import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { roleLabel } from '../../lib/roles'
import { clock, shortDate } from '../../pages/home/homeLogic'
import { useHomeData } from '../../shell/HomeData'
import Sheet from './Sheet'

/** What the foot of Home says on the computer. */
function System() {
  const { data } = useHomeData()
  if (!data) return null
  const parts = [
    data.system?.headline ?? 'All systems normal', data.cpm_imported_at && `CPM data from ${shortDate(data.cpm_imported_at)}`,
    `updated ${clock(new Date(data.generated_at))}`, data.version && `UEP ${data.version}`,
  ]
  return <p className="pn-hint">{parts.filter(Boolean).join(', ')}</p>
}

export default function AccountSheet() {
  const { user, logout } = useAuth()
  return (
    <Sheet title={user.full_name || user.username} note={roleLabel(user.role?.name)}>
      <p className="pn-notice">On the phone you see and export. Sending work stays on the computer.</p>
      <div className="pn-stack">
        <Link className="pn-second is-grey" to="/change-password">Change password</Link>
        <button type="button" className="pn-second is-grey" onClick={logout}>Sign out</button>
      </div>
      <System />
    </Sheet>
  )
}
