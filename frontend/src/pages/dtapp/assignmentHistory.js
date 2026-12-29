// The assignment history of health checks and of drive tests: one page, and
// here what differs, the batches and what a site of one says.
import api from '../../api/client'

/** `good` is for a result; without it the word stays quiet. */
const HC_STATES = { Ready: { words: 'Ready', good: true }, NotReady: { words: 'Not ready', good: false } }
const DT_STATES = {
  done: { words: 'Tested', good: true },
  review: { words: 'To review' },
  sent_back: { words: 'Sent back', good: false, icon: 'back' },
  returned: { words: 'Returned', good: false, icon: 'back' },
  moved: { words: 'Moved' },
}
const part = (tone, count) => ({ tone, count })

const hcBatch = (row) => ({
  ...row, assigned_at: row.created_at, total: row.task_count, back: row.sites_ready + row.sites_not_ready, owed: row.sites_pending,
  parts: [part('good', row.sites_ready), part('bad', row.sites_not_ready), part('start', row.sites_pending)],
  villages: row.site_codes.map((code) => ({ code })),
})
const dtBatch = (row) => ({
  ...row, total: row.sites.length, back: row.done,
  parts: [part('good', row.done), part('work', row.review), part('start', row.sites.length - row.done - row.review)],
  villages: row.sites.flatMap((site) => [{ code: site.site_code }, ...site.villages]),
})
/** The find field looks for a batch by its code, its sites and their villages. */
const findable = (row) => ({ ...row, site_code: row.code })

export const HISTORY = {
  hc: {
    label: 'Health check assignments',
    done: 'Results back',
    allDone: 'All results are back',
    list: () => api.get('/hc/assignments').then((r) => r.data.map(hcBatch).map(findable)),
    sites: (batch) => api.get(`/hc/assignments/${batch.id}`).then((r) => r.data.tasks.map((task) => ({ ...task, state: HC_STATES[task.overall_result] }))),
  },
  dt: {
    label: 'Drive test assignments',
    done: 'Drive-tested',
    allDone: 'Nothing is waiting',
    list: () => api.get('/assignments/drive-tests').then((r) => r.data.map(dtBatch).map(findable)),
    sites: async (batch) => batch.sites.map((site) => ({ ...site, id: site.work_item_id, state: DT_STATES[site.state] })),
  },
}
