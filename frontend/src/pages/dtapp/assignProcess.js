// What differs between assigning health checks and drive tests (UEP-83); the
// page is the same for both.
import api from '../../api/client'

/** Sites Home counts as waiting to be assigned. */
const HC_READY = new Set(['New', 'Ready for re-check'])

export const PROCESS = {
  hc: {
    title: 'Health check assignment',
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
    title: 'Drive test assignment',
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
