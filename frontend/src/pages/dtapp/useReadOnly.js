import { useAuth } from '../../context/AuthContext'
import { can } from '../../lib/access'

/** Whether the page is at See for this person: every list, no decision. The
 * server refuses the same. */
export const useReadOnly = (feature) => !can(useAuth().user, feature, 'edit')
