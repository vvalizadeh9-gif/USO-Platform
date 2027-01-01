import { FEATURE as F } from '../lib/access'

/** Who opens Admin > Today (GET /admin/today): PM decides the CPM changes there. */
export const TODAY_NEED = { any: [F.ADMIN_OVERVIEW, [F.CPM_CHANGE_REQUESTS, 'edit']] }

const WAITING = [
  ['passwords', (d) => d.password_requests > 0],
  ['unknown', (d) => d.unknown_names?.length > 0],
  ['changes', (d) => d.cpm_changes > 0],
  ['copy', (d) => Boolean(d.copy)],
  ['backup', (d) => d.backup?.waiting],
  ['quiet', (d) => d.quiet_accounts?.length > 0],
]
/** The kinds of thing that wait, in the order they are asked. The side bar's
 * number and the page's title both count these. */
export const waitingKinds = (data) => (data ? WAITING.filter(([, waits]) => waits(data)).map(([kind]) => kind) : [])
