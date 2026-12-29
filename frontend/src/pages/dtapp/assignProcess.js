// What differs between assigning health checks and drive tests (UEP-83); the
// page is the same for both.
import api from '../../api/client'
import { FEATURE as F, can } from '../../lib/access'

/** The server takes at most this many sites in one assignment. */
export const MAX_ASSIGN = 500
/** Sites Home counts as waiting to be assigned. */
const HC_READY = new Set(['New', 'Ready for re-check'])

export const PROCESS = {
  hc: {
    title: 'Assign health checks',
    page: F.HC_ASSIGN,
    steps: [['hc1', 'To assign'], ['hc2', 'With contractors'], ['hc3', 'Results to check']],
    list: () => api.get('/hc/basket').then((r) => r.data.filter((row) => HC_READY.has(row.hc_state))),
    loads: () => api.get('/hc/contractors/load').then((r) => r.data),
    waits: 'hcAssign',
    dueIn: 'hcCheck',
    exportKey: 'hc-assign',
    empty: 'No site is waiting for a health check.',
    send: async (ids, contractor) => {
      const { data } = await api.post('/hc/assignments', { contractor_id: contractor.contractor_id, work_item_ids: ids })
      return `/hc/assignments/${data.id}/undo`
    },
  },
  dt: {
    title: 'Assign drive tests',
    page: F.DT_ASSIGNMENT,
    steps: [['dt4', 'To assign'], ['dt5', 'With contractors'], ['dt6', 'Results to review']],
    list: () => api.get('/hc/queues/dt-assignment').then((r) => r.data),
    loads: () => api.get('/drive-test/contractors/load').then((r) => r.data),
    waits: 'dtAssign',
    dueIn: 'dtTest',
    exportKey: 'dt-assign',
    empty: 'No site is waiting for a drive test.',
    send: async (ids, contractor) => {
      const { data } = await api.post('/work-items/assign', { work_item_ids: ids, contractor_id: contractor.contractor_id, assignment_type: 'official' })
      return `/work-items/assign/${data.batch_id}/undo`
    },
  },
}

/** The contractor who checked every one of these sites last, or null. */
export function previousContractor(sites) {
  const ids = new Set(sites.map((site) => site.previous_contractor_id ?? null))
  return ids.size === 1 ? [...ids][0] : null
}

/** Villages an assignment records: of a site with new villages, only those. */
export const villagesToAssign = (site) => site.new_villages || (site.villages || []).length || 1

/** Whether this person assigns here: the page at Change, or in all provinces. */
export const mayAssign = (user, process) => can(user, PROCESS[process].page, 'edit') || can(user, F.ASSIGN_ALL_PROVINCES, 'edit')

/** Whether this person may move a site from one contractor to another. */
export const mayMove = (user) => can(user, F.REASSIGN_WORK, 'edit') || can(user, F.ASSIGN_ALL_PROVINCES, 'edit')

/** The views of an Assign page, for what this person may do there. */
export const assignViews = (user, process) => [
  { value: '', label: 'To assign' },
  ...(mayAssign(user, process) ? [{ value: 'paste', label: 'Paste a list' }] : []),
  ...(mayMove(user) ? [{ value: 'move', label: 'With contractors' }] : []),
  ...(process === 'hc' ? [{ value: 'history', label: 'Assignment history' }] : []),
]
