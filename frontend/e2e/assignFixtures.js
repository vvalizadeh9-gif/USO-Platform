// Assigning in all provinces (UEP-114): the owner, a pasted list as the server
// reads it, and the sites contractors hold.
import * as W from './workFixtures.js'

/** The coordinator who assigns in all provinces, from what a coordinator has. */
export const asOwner = (access) => ({ ...access, features: { ...access.features, assign_all_provinces: 'edit' }, exceptions: ['assign_all_provinces'] })

export const ownerName = { full_name: 'Sara Karimi' }

const siteOf = ({ work_item_id, site_code, site_type, province, villages, contractor_id }, i) => ({
  work_item_id, site_code, site_type, province, days_waiting: i % 30, villages: villages ?? [], village_count: villages?.length ?? 0,
  contractor_id: contractor_id ?? (i % W.contractorLoad.length) + 1,
})
const heldBy = (row) => ({ ...row, contractor: W.contractorLoad.find((c) => c.contractor_id === row.contractor_id).name })

/** GET /assignments/with-contractors */
export const heldSites = (process) => (process === 'dt' ? W.dtInProgress : W.hcBasket.slice(40, 100)).map(siteOf).map(heldBy)

/** POST /assignments/check: SITE-1… can be assigned, SITE-2… is with a
 * contractor, and any other is not in UEP. */
export function checkLines({ lines }) {
  const seen = new Set()
  return {
    rows: lines.map((text) => {
      const code = text.split('-').slice(0, 2).join('-')
      const site = W.hcBasket.find((row) => row.site_code === code)
      const base = { text, villages: [], village_count: 0, new_villages: 0, previous_contractor_id: null }
      if (seen.has(code)) return { ...base, state: 'repeated', reason: 'Already in the list' }
      seen.add(code)
      if (site) return { ...base, ...siteOf(site, 1), state: 'ready', reason: null }
      return { ...base, state: 'blocked', reason: code.startsWith('SITE-2') ? 'In health check with پارس تل' : 'Site not found' }
    }),
  }
}

const STATES = ['done', 'done', 'review', 'waiting', 'done', 'sent_back', 'moved', 'returned']
const DAY = 86400000
const dtBatch = (i) => {
  const sites = Array.from({ length: 3 + (i % 6) }, (_, j) => {
    const { work_item_id, site_code, province, villages } = W.dtAssignment[(i * 3 + j) % W.dtAssignment.length]
    return { work_item_id, site_code, province, villages: villages ?? [], state: i > 8 ? 'done' : STATES[(i + j) % STATES.length], reason: i <= 8 && ['sent_back', 'returned'].includes(STATES[(i + j) % STATES.length]) ? 'Road is closed' : null }
  })
  const count = (...states) => sites.filter((site) => states.includes(site.state)).length
  const { contractor_id, name } = W.contractorLoad[i % W.contractorLoad.length]
  const at = Date.now() - (2 + i * 3) * DAY
  return {
    id: 900 - i, code: `DT-${900 - i}`, contractor_id, contractor: name, assigned_by: i > 12 ? 'CPM' : ['Sara Karimi', 'Sara PM'][i % 2],
    assigned_at: new Date(at).toISOString(), due_at: new Date(at + 14 * DAY).toISOString(),
    aging_days: i > 12 ? null : 2 + i * 3, done: count('done'), review: count('review'), owed: count('waiting', 'sent_back'), sites,
  }
}
/** GET /assignments/drive-tests: the drive test assignment history. */
export const driveTestBatches = Array.from({ length: 18 }, (_, i) => dtBatch(i))
