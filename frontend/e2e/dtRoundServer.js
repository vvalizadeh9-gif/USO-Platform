// A server for one site's whole way (UEP-83): what one person does, the next
// one sees. It keeps only what the pages ask for: the step the site is at, its
// round, and what happened. The rules themselves are the backend's, tested in
// backend/tests/test_uep83_*.py.
import { checkOf, problemCategories } from './dtAppFixtures.js'

const DAY = 86400000
const now = () => new Date().toISOString()
const day = () => now().slice(0, 10)

export const SITE = { work_item_id: 1, site_code: 'KR9001', province: 'کرمان', site_type: 'New Site', requested_technologies: ['2G', '4G'] }
const VILLAGES = [{ id: 11, code: '252901', name: 'گلزار', is_new: false }, { id: 12, code: '252902', name: 'رابر', is_new: false }]
const CONTRACTOR = { contractor_id: 1, name: 'پیشرو فن', open: 3, late: 0, provinces: [] }
const ROW = { ...SITE, technologies: SITE.requested_technologies, villages: VILLAGES }

export class DtRoundServer {
  constructor() {
    Object.assign(this, { step: 'hc_assign', round: 1, dtRound: 1, events: [], result: null, test: null, sentBack: null, fix: null, batch: null })
  }

  /** @returns {object} the body of the answer, or undefined when it is not about this site */
  answer(method, path, body) {
    const found = (method === 'GET' ? this.reads : this.writes).find(([shape]) => shape.test(path))
    return found?.[1](body)
  }

  at(step, row) { return this.step === step ? [row] : [] }

  log(kind, phase, more) {
    this.events.unshift({ kind, phase, phase_round: phase === 'drive_test' ? this.dtRound : this.round, at: now(), title: kind, ...more })
  }

  get task() {
    return { ...ROW, id: 21, round_no: this.round, overall_result: this.result && (this.result.every((t) => t.result === 'Normal') ? 'Ready' : 'NotReady'), technologies: this.result ?? [] }
  }

  get hcBatch() {
    const { overall_result: result } = this.task
    const count = (value) => (result === value ? 1 : 0)
    return {
      id: 5, code: 'HC-5', round: this.round, assigned_at: now(), assigned_by: 'Programme Manager', due_at: new Date(Date.now() + DAY).toISOString(), completed_at: null,
      sites: 1, counts: { ready: count('Ready'), not_ready: count('NotReady'), pending: result ? 0 : 1, to_decide: this.step === 'hc_decide' ? 1 : 0 },
      site_rows: [{
        ...ROW, task_id: 21, round: this.round, result, state: this.step === 'hc_decide' ? 'to_decide' : 'pending', decision: null, submitted_at: now(), reason_categories: [],
        not_normal: this.task.technologies.filter((t) => t.result !== 'Normal'),
      }],
    }
  }

  get batchDetail() {
    const { status, letter } = this.batch
    const none = { no: null, date: null, file_id: null }
    return {
      number: 41, status, imported: false, sent_at: null, letters: { mtn: letter ?? none, ict: none, cra: none }, villages_count: 2, sites_count: 1, regions: [],
      mojri: status === 'sent' ? { in_mojri: 0, waiting: 2, follow_up: 0 } : null, mtn_letter_date: letter?.date, letter_text: '', excel_filename: 'batch.xlsx',
      villages: VILLAGES.map((v) => ({ ...SITE, item_id: v.id, village_id: v.id, village_code: v.code, village_name: v.name, mojri: status === 'sent' ? 'waiting' : null })),
    }
  }

  reads = [
    [/^\/hc\/basket$/, () => this.at('hc_assign', { ...ROW, hc_state: this.round > 1 ? 'Ready for re-check' : 'New', round_no: this.round, days_waiting: 1, previous_contractor_id: this.round > 1 ? 1 : null })],
    [/contractors\/load$/, () => [CONTRACTOR]],
    [/^\/hc\/my\/assignments$/, () => (['hc_check', 'hc_decide'].includes(this.step) ? [{ ...this.hcBatch, tasks: [this.task] }] : [])],
    [/^\/hc\/batches$/, () => ({ rows: this.at('hc_decide', this.hcBatch) })],
    [/^\/hc\/batches\/5$/, () => this.hcBatch],
    [/^\/reference\/problem-categories$/, () => problemCategories],
    [/^\/hc\/queues\/remediations$/, () => this.at('fixing', { ...ROW, ...this.fix, round_no: this.round })],
    [/^\/hc\/queues\/reroutes$/, () => []],
    [/^\/hc\/queues\/dt-assignment$/, () => this.at('dt_assign', { ...ROW, days_waiting: 1, hc_contractor: CONTRACTOR.name })],
    [/^\/drive-tests\/my\/queue$/, () => this.at('dt_test', { ...ROW, sla_days: 14, days_since_assigned: 1, on_air_date: '2026-01-01', status: this.sentBack ? 'sent_back' : 'with_contractor', sent_back_comment: this.sentBack, ssv_kept: this.sentBack ? VILLAGES.map((v) => v.id) : [] })],
    [/^\/drive-test\/tests$/, () => ({ rows: this.at('dt_review', { ...ROW, ...this.test, drive_test_id: 31, round: this.dtRound, contractor: CONTRACTOR.name, submitted_at: now(), reports: VILLAGES.map((v) => ({ id: v.id, village_id: v.id, name: `SSV_${v.code}.zip`, size: 1000, check: checkOf(SITE.requested_technologies) })) }) })],
    [/^\/hc\/sites\/1\/card$/, () => ({ ...ROW, step: this.step, teams: this.step === 'fixing' ? [this.fix.category] : [] })],
    [/^\/hc\/sites\/1\/history$/, () => this.events],
    [/^\/hc\/sites\/history$/, () => ({ rows: [{ ...ROW, step: this.step, teams: [], rejected: this.events.filter((e) => /failed|rejected/.test(e.kind)).length, changed_at: now() }], total: 1, rejected_total: 1 })],
    [/^\/submissions\/summary$/, () => ({
      ready: {}, batches: {}, follow_up: { late: 0 }, mojri: { stale: false, follow_up_days: 30 }, can_act: true, is_pm: true, scoped: false, regions: [], owner: { id: 1, name: 'Amir' },
      cycle: { days: 14, next_number: 41, last_number: 40, last_date: day(), day: 1, due_in: 13 },
    })],
    [/^\/submissions\/ready$/, () => ({ sites: this.at('dt_done', { ...ROW, dt_date: day(), villages_ready: 2, villages_total: 2, villages: VILLAGES.map((v) => ({ ...v, reason: 'new_dt', ssv: true })) }) })],
    [/^\/submissions\/cpm-only$/, () => ({ no_ssv: 0, counted: 0, rows: [], mismatch: [] })],
    [/^\/submissions\/batches$/, () => ({ rows: this.batch ? [{ ...this.batchDetail, villages: 2, sites: 1 }] : [] })],
    [/^\/submissions\/batches\/41$/, () => this.batchDetail],
    [/^\/submissions\/mine$/, () => {
      const isIn = this.batch?.status === 'sent'
      const villages = VILLAGES.map((v) => ({ ...v, state: isIn ? 'submitted' : 'not_submitted', batch_number: isIn ? 41 : null, letter_date: isIn ? day() : null }))
      return { sites: [{ ...SITE, dt_date: day(), submitted: isIn ? 2 : 0, total: 2, villages }], submitted: isIn ? 1 : 0, next_batch_in: 13 }
    }],
  ]

  writes = [
    [/^\/hc\/assignments$/, () => { this.step = 'hc_check'; this.result = null; this.log('assigned', 'health_check', { subject: CONTRACTOR.name }); return { id: 5 } }],
    [/^\/hc\/tasks\/21\/result$/, (body) => {
      this.result = body.technology_results
      this.step = 'hc_decide'
      const bad = this.result.filter((t) => t.result !== 'Normal')
      this.log(bad.length ? 'failed' : 'passed', 'health_check', { subject: bad.map((t) => t.technology).join(', '), detail: bad.map((t) => `${t.technology}: ${t.comment}`).join(', ') || null, actor: CONTRACTOR.name })
      return {}
    }],
    [/^\/hc\/results\/review-bulk$/, (body) => {
      const [category] = body.problem_categories
      this.fix = { id: 71, category, owner_role: 'CpgPower', days_open: 0, days_late: 0, opened_at: now(), due_at: new Date(Date.now() + 7 * DAY).toISOString() }
      this.step = 'fixing'
      this.log('routed', 'health_check', { subject: category })
      return {}
    }],
    [/^\/hc\/fixes\/71\/close$/, (body) => { this.log('fixed', 'health_check', { subject: this.fix.category, detail: body.note }); this.step = 'hc_assign'; this.round += 1; return {} }],
    [/^\/hc\/results\/confirm$/, () => { this.step = 'dt_assign'; this.log('confirmed', 'health_check'); return { batch_id: 1 } }],
    [/^\/work-items\/assign$/, () => { this.step = 'dt_test'; this.log('dt_assigned', 'drive_test', { subject: CONTRACTOR.name }); return { batch_id: 2 } }],
    [/^\/work-items\/1\/site-zip\/parts$/, () => ({ part: 'a'.repeat(64) })],
    [/^\/work-items\/1\/site-zip$/, () => ({ villages: VILLAGES.map((v) => ({ village_id: v.id, check: checkOf(SITE.requested_technologies), error: null })) })],
    [/^\/work-items\/1\/drive-test$/, (body) => {
      this.test = { execution_date: day(), contractor_comment: body?.comment ?? null }
      this.step = 'dt_review'
      this.log('dt_submitted', 'drive_test', { subject: '2' })
      return {}
    }],
    [/^\/drive-tests\/31\/coordinator-review$/, (body) => {
      const isDone = body.decision === 'Approved'
      this.log(isDone ? 'dt_approved' : 'dt_rejected', 'drive_test', { detail: body.comment })
      this.step = isDone ? 'dt_done' : 'dt_test'
      if (!isDone) { this.sentBack = body.comment; this.dtRound += 1 }
      return {}
    }],
    [/^\/submissions\/batches$/, () => { this.batch = { status: 'draft' }; this.step = 'submitted'; return { number: 41 } }],
    [/^\/submissions\/batches\/41\/send$/, () => { Object.assign(this.batch, { status: 'sent', letter: { no: '4841/1405', date: day(), file_id: null } }); this.log('submitted', 'submission', { title: 'Sent to ICT in batch #41' }); return {} }],
  ]

  /** Answers this page's calls about the site; the rest stay with mockApi. */
  serve(page) {
    return page.route('**/api/v1/**', async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname.replace('/api/v1', '')
      const isJson = request.headers()['content-type']?.includes('json')
      const body = this.answer(request.method(), path, isJson ? request.postDataJSON() : undefined)
      return body === undefined ? route.fallback() : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    })
  }
}
