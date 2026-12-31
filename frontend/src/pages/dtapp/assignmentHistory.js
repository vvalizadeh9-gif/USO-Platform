// The assignment history of health checks and of drive tests: one page, and
// here what differs, the batches and what a site of one says.
import api from '../../api/client'

const part = (tone, words, count) => ({ tone, words, count })

/** A site's part of the batch; `why` is what the contractor or we wrote. */
const HC_KINDS = { Ready: 'good', NotReady: 'bad' }
const DT_KINDS = { done: 'good', review: 'work', sent_back: 'bad', returned: 'bad', waiting: 'start', moved: 'gone' }

const hcWhy = (task) => (task.technologies ?? []).filter((t) => t.result && t.result !== 'Normal')
  .map((t) => ({ technology: t.technology, reason: t.reason_category, comment: t.comment }))

const hcBatch = (row) => ({
  ...row, assigned_at: row.created_at, total: row.task_count, back: row.sites_ready + row.sites_not_ready, owed: row.sites_pending,
  parts: [part('good', 'Normal', row.sites_ready), part('bad', 'Not normal', row.sites_not_ready), part('start', 'Waiting', row.sites_pending)],
  villages: row.site_codes.map((code) => ({ code })),
})
const dtBatch = (row) => {
  const count = (kind) => row.sites.filter((site) => DT_KINDS[site.state] === kind).length
  return {
    ...row, total: row.sites.length, back: row.done,
    parts: [part('good', 'Tested', count('good')), part('bad', 'Sent back', count('bad')), part('work', 'To review', count('work')), part('start', 'Waiting', count('start')), part('gone', 'Moved', count('gone'))],
    villages: row.sites.flatMap((site) => [{ code: site.site_code }, ...site.villages]),
  }
}
/** The find field looks for a batch by its code, its sites and their villages. */
const findable = (row) => ({ ...row, site_code: row.code })

export const HISTORY = {
  hc: {
    label: 'Health check assignments',
    list: () => api.get('/hc/assignments').then((r) => r.data.map(hcBatch).map(findable)),
    sites: (batch) => api.get(`/hc/assignments/${batch.id}`).then((r) => r.data.tasks.map((task) => ({ ...task, kind: HC_KINDS[task.overall_result] ?? 'start', why: hcWhy(task) }))),
  },
  dt: {
    label: 'Drive test assignments',
    list: () => api.get('/assignments/drive-tests').then((r) => r.data.map(dtBatch).map(findable)),
    sites: async (batch) => batch.sites.map((site) => ({ ...site, id: site.work_item_id, kind: DT_KINDS[site.state], why: site.reason ? [{ comment: site.reason }] : [] })),
  },
}
