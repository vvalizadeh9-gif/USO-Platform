// API payloads for the Health check, Drive test and All sites work pages
// (UEP-06), at a size that overflows their cards. Apart from fixtures.js
// because that file reads the map from disk at import, which the unit tests'
// jsdom cannot; src/test/dtAppApi.jsx imports this one.
import { OWNERS, REASONS } from './acceptanceFixtures.js'

const PROVINCES = ['تهران', 'اصفهان', 'فارس', 'خراسان رضوی', 'کرمان', 'یزد', 'گیلان', 'مازندران']
const CONTRACTORS = ['پیشرو فن', 'ارتباط گستر', 'نوآوران شبکه', 'پارس تل', 'آریا موج', 'راه ارتباط']

const step = (count, late, sla = 14) => ({ count, late, oldest_days: 40, sla_days: sla })
export const pipelineSummary = {
  hc1: step(728, 26), hc2: step(320, 26), hc3: step(12, 0), dt4: step(38, 6),
  dt5: step(86, 4), dt6: step(7, 0), done: step(1200, 0, null), remediation: step(9, 2, null),
  reroutes: step(2, 0), sent_back: step(10, 1),
}

export const contractorLoad = CONTRACTORS.map((name, i) => ({
  contractor_id: i + 1,
  name,
  open: (i * 7) % 30,
  late: i % 3,
  avg_submit_days: i % 2 ? null : 4 + i,
  provinces: [{ province: PROVINCES[i % PROVINCES.length], share: 0.6 }],
}))

export const hcResults = Array.from({ length: 40 }, (_, i) => ({
  task_id: 900 + i,
  work_item_id: 7000 + i,
  site_code: `SITE-${50000 + i}`,
  province: PROVINCES[i % PROVINCES.length],
  site_type: 'Macro',
  overall_result: i % 3 ? 'Ready' : 'NotReady',
  problem_category: null,
  problem_categories: i % 3 ? [] : ['Temp Power'],
  round_no: 1 + (i % 2),
  requested_technologies: ['2G', '4G'],
  reviewed: false,
  assignment_code: `HC-${1500 + i}`,
  contractor_name: CONTRACTORS[i % CONTRACTORS.length],
  technologies: [
    { technology: '2G', result: 'Normal', reason_category: null, comment: null },
    { technology: '4G', result: i % 3 ? 'Normal' : 'NotNormal', reason_category: null, comment: i % 3 ? null : 'آنتن آسیب دیده است' },
  ],
  completed_at: new Date(Date.now() - i * 86400000).toISOString(),
  days_waiting: i,
}))

export const dtReview = Array.from({ length: 30 }, (_, i) => ({
  drive_test_id: 800 + i,
  work_item_id: 8000 + i,
  site_code: `SITE-${60000 + i}`,
  site_type: 'Macro',
  province: PROVINCES[i % PROVINCES.length],
  contractor_name: CONTRACTORS[i % CONTRACTORS.length],
  execution_date: '2026-10-01',
  submitted_at: new Date(Date.now() - i * 86400000).toISOString(),
  days_waiting: i,
  report_link: null,
  evidence: i % 4 ? [{ id: i, original_filename: `report-${i}.pdf`, content_type: 'application/pdf', size_bytes: 120000, uploaded_at: null }] : [],
}))

/** Problems that are not resolved yet. The third was called fixed by its team
 * and waits for the PM, the fourth waits for a team to be chosen. */
export const remediations = Array.from({ length: 30 }, (_, i) => ({
  id: i + 1,
  task_id: 5000 + i,
  work_item_id: 9000 + i,
  site_code: `SITE-${70000 + i}`,
  province: PROVINCES[i % PROVINCES.length],
  category: ['Temp Power', 'CPG Project', 'Managed Service'][i % 3],
  owner_role: i === 2 || i === 3 ? 'PM' : ['CpgPower', 'CpgRolloutPM', 'ManagedService'][i % 3],
  with_pm: i === 2 || i === 3,
  to_confirm: i === 2,
  sent_back: false,
  round_no: 1,
  technologies: ['4G'],
  problems: [{ technology: '4G', comment: 'برق سایت قطع است' }],
  issue: 'برق سایت قطع است',
  days_open: 30 - i,
  days_late: i < 5 ? 5 - i : 0,
  total_days: 34 - i,
  opened_at: '2026-10-01T08:00:00Z',
  due_at: ['2026-10-08T08:00:00Z', '2026-10-08T08:00:00Z', '2026-10-11T08:00:00Z'][i % 3],
  moves: i < 2 ? 3 : i % 3,
  moved_by: null,
  moved_why: i === 2 ? 'Power is back' : i === 3 ? 'Nobody knows the owner of this' : null,
  file: i % 2 ? null : { name: 'site-photos.zip', size: 3400000 },
  also_waiting_on: [],
}))

const STAGES = ['HC In Progress', 'HC Review', 'Ready for Assignment', 'Assigned', 'Returned by Contractor', 'DT Submitted', 'DT Done', 'Problematic']
export const workItems = (url) => {
  const stage = new URL(url).searchParams.get('stage')
  return Array.from({ length: 100 }, (_, i) => ({
    id: 10000 + i,
    site_code: `SITE-${80000 + i}`,
    site_type: i % 3 ? 'Macro' : 'Micro',
    province: PROVINCES[i % PROVINCES.length],
    requested_technology: '2G/4G',
    current_stage: stage || STAGES[i % STAGES.length],
    project_name: null,
    launch_date_shamsi: '1405/06/12',
    village: null,
    village_count: 0,
    contractor_name: i % 2 ? CONTRACTORS[i % CONTRACTORS.length] : null,
    assignment_date: null, assignment_user: null, returned_date: null, dt_submission_date: null,
    dt_approval_date: null, dt_approval_user: null, aging_days: null, assigned_aging_days: 12,
  }))
}
export const workItemCounts = {
  All: 2468, 'HC In Progress': 320, 'HC Review': 12, 'Ready for Assignment': 38, Assigned: 86,
  'Returned by Contractor': 4, 'DT Submitted': 7, 'DT Done': 1200, Problematic: 801,
}

export const hcBasket = Array.from({ length: 240 }, (_, i) => ({
  work_item_id: i + 1,
  site_code: `SITE-${10000 + i}`,
  province: PROVINCES[i % PROVINCES.length],
  site_type: 'Macro',
  requested_technologies: i % 2 ? ['2G', '4G'] : ['3G'],
  dt_status: i % 5 ? null : 'Ongoing',
  hc_state: i % 9 ? 'New' : 'Ready for re-check',
  assignable: true,
  round_no: i % 9 ? 1 : 2,
  returning_reason: null,
  days_waiting: (i * 7) % 90,
  waiting_since: null,
  village: i % 4 ? `روستای ${i}` : null,
  village_count: i % 4 ? 1 + (i % 3) : 0,
  villages: i % 4 ? villagesFor(i, 1 + (i % 3)) : [],
  previous_contractor: i % 9 ? null : CONTRACTORS[i % CONTRACTORS.length],
  previous_contractor_id: i % 9 ? null : (i % CONTRACTORS.length) + 1,
}))

/** A site's villages: id, name, code and whether CPM added it since. */
function villagesFor(i, n, fresh = 0) {
  return Array.from({ length: n }, (_, j) => ({ id: i * 10 + j, name: `روستای ${i}-${j + 1}`, code: `${7700 + i * 10 + j}`, is_new: j < fresh }))
}

export const hcInProgress = Array.from({ length: 6 }, (_, i) => ({
  assignment_id: i + 1, code: `HC-${1400 + i}`, contractor_id: i + 1, contractor_name: CONTRACTORS[i],
  assigned_at: null, days_outstanding: 40 - i, sites_total: 12, sites_submitted: 4, sites_pending: 8,
  pending_sites: [],
  pending: Array.from({ length: 8 }, (_, j) => ({
    task_id: i * 10 + j + 1, work_item_id: 20000 + i * 10 + j, site_code: `SITE-${20000 + i * 10 + j}`,
    province: PROVINCES[(i + j) % PROVINCES.length], assigned_at: null, days_waiting: 40 - i * 5,
  })),
}))

export const dtAssignment = Array.from({ length: 38 }, (_, i) => ({
  work_item_id: 5000 + i, site_code: `SITE-${30000 + i}`, site_type: 'Macro', province: PROVINCES[i % PROVINCES.length],
  requested_technologies: ['2G', '4G'], rounds_taken: i % 4 === 0 ? 2 : 1, hc_contractor: CONTRACTORS[i % CONTRACTORS.length],
  ready_since: null, days_waiting: 20 - (i % 20), returned_reason: i % 7 ? null : 'راه بسته است', returned_at: null,
  village: `ده ${i}`, village_count: 1, new_villages: i % 5 === 0 ? 1 : 0,
  villages: villagesFor(500 + i, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 1 : 0),
}))

export const dtInProgress = Array.from({ length: 96 }, (_, i) => ({
  work_item_id: 6000 + i, site_code: `SITE-${40000 + i}`, site_type: 'Macro', province: PROVINCES[i % PROVINCES.length],
  requested_technologies: ['4G'], contractor_id: (i % CONTRACTORS.length) + 1, contractor_name: CONTRACTORS[i % CONTRACTORS.length],
  assigned_at: null, days_since_assigned: i % 30, status: i % 9 ? 'with_contractor' : 'sent_back',
  sent_back_comment: i % 9 ? null : 'گزارش ناقص است', sent_back_at: null,
}))

/** UEP-14: Checks batches and Tests sites. */
export const hcBatches = {
  counts: { open: 6, to_decide: 3, overdue: 1, completed: 4 },
  rows: Array.from({ length: 30 }, (_, i) => ({
    id: i + 1,
    code: `HC-16OCT-${String(i + 1).padStart(2, '0')}`,
    contractor_id: (i % 3) + 1,
    contractor: CONTRACTORS[i % CONTRACTORS.length],
    assigned_at: '2026-10-16T08:00:00Z',
    assigned_by: 'Sara PM',
    due_at: '2026-10-18T08:00:00Z',
    completed_at: null,
    sla_days: 2,
    round: i === 2 ? 2 : 1,
    sites: 9,
    counts: { ready: 5, not_ready: 1, pending: 3, to_decide: i % 2 ? 6 : 0 },
    status: i % 2 ? 'to_decide' : 'open',
  })),
}

/** The assignment history (GET /hc/assignments), and one of it. */
export const hcAssignments = hcBatches.rows.map((row) => ({
  id: row.id, code: row.code, contractor_id: row.contractor_id, contractor: row.contractor, assigned_by: row.assigned_by,
  created_at: row.assigned_at, due_at: row.due_at, task_count: row.sites, sites_ready: row.counts.ready,
  sites_not_ready: row.counts.not_ready, sites_pending: row.counts.pending, aging_days: 3,
  site_codes: Array.from({ length: row.sites }, (_, j) => `HC${row.id}-${j}`),
}))
export const hcAssignmentDetail = (id) => ({
  ...hcAssignments[id - 1],
  tasks: hcBatchDetail(id).site_rows.map((site) => ({
    id: site.task_id, work_item_id: site.work_item_id, site_code: site.site_code, province: site.province,
    round_no: site.round, overall_result: site.result,
    technologies: site.not_normal.map((why) => ({ technology: why.technology, result: 'Not normal', reason_category: site.reason_categories[0], comment: why.comment })),
  })),
})

/** One batch's sites (GET /hc/batches/:id): to decide first, then pending, then decided. */
export const hcBatchDetail = (id) => {
  const row = hcBatches.rows[(id - 1) % hcBatches.rows.length]
  const state = (j) => (j < 6 ? 'to_decide' : j < 8 ? 'pending' : 'decided')
  return {
    ...row,
    site_rows: Array.from({ length: 9 }, (_, j) => ({
      task_id: id * 100 + j,
      work_item_id: 3000 + j,
      site_code: `HC${id}-${j}`,
      province: PROVINCES[j % PROVINCES.length],
      round: 1,
      villages: villagesFor(id * 100 + j, 1 + (j % 3)),
      result: state(j) === 'pending' ? null : j === 1 ? 'NotReady' : 'Ready',
      not_normal: j === 1 ? [{ technology: '2G', comment: 'Transmission link down' }] : [],
      reason_categories: j === 1 ? ['Managed Service'] : [],
      submitted_at: state(j) === 'pending' ? null : '2026-10-17T08:00:00Z',
      hours_taken: 24,
      late: j === 3,
      state: state(j),
      decision: state(j) === 'decided' ? 'Confirmed ready → Drive test' : null,
      decided_by: null,
      decided_at: null,
    })),
  }
}

const jobs = (on) => ({ hc: on, dt: on, acceptance: on, plan: on })
const EVERY_JOB = jobs(true)
const NO_JOB = jobs(false)

/** Admin › Contractors (UEP-31). */
export const adminContractors = [
  ...CONTRACTORS.map((name, i) => ({
    id: i + 1, name, source: 'cpm', jobs: EVERY_JOB, created_at: '2025-01-10T08:00:00Z',
    open_hc: i, open_dt: 2 * i, provinces: [PROVINCES[i % PROVINCES.length]], sites: [{ province: 'Tehran', sites: 4 + i }, { province: 'Fars', sites: 2 }],
  })),
  { id: 101, name: 'زاگرس لینک', source: 'cpm', jobs: NO_JOB, created_at: '2026-11-27T08:00:00Z', open_hc: 0, open_dt: 0, provinces: [], sites: [] },
  { id: 102, name: 'رایان سازه', source: 'cpm', jobs: NO_JOB, created_at: '2024-03-01T08:00:00Z', open_hc: 2, open_dt: 0, provinces: [PROVINCES[0]], sites: [] },
  { id: 103, name: 'کویر نت', source: 'manual', jobs: EVERY_JOB, created_at: '2026-11-20T08:00:00Z', open_hc: 0, open_dt: 0, provinces: [], sites: [] },
]

/** A contractor's own health checks (GET /hc/my/assignments). */
export const myAssignments = [
  {
    id: 1, code: 'HC-27NOV-05', title: 'HC-27NOV-05', contractor_id: 1, status: 'Open', remarks: null,
    created_at: '2026-11-27T08:00:00Z', due_at: new Date(Date.now() + 23 * 3600000).toISOString(),
    tasks: Array.from({ length: 12 }, (_, j) => ({
      id: 400 + j, work_item_id: 4000 + j, site_code: `W${4300 + j}`, site_type: j % 2 ? 'Add Tech' : 'New Site',
      province: PROVINCES[j % PROVINCES.length], requested_technologies: ['2G', '4G'],
      overall_result: j < 7 ? (j === 2 ? 'NotReady' : 'Ready') : null, technologies: [],
    })),
  },
  {
    id: 2, code: 'HC-20NOV-02', title: 'HC-20NOV-02', contractor_id: 1, status: 'Completed', remarks: null,
    created_at: '2026-11-20T08:00:00Z', due_at: '2026-11-22T08:00:00Z',
    tasks: [{ id: 300, work_item_id: 3900, site_code: 'W4200', site_type: 'New Site', province: PROVINCES[1], requested_technologies: ['3G'], overall_result: 'Ready', technologies: [] }],
  },
]

// UEP-40: Admin › Reasons, as the pickers and the admin tab read them.
const reason = (id, kind, label, sort, extra = {}) => ({ id, kind, label, sort, active: true, needs_note: false, ...extra })
export const reasonsAdmin = {
  'dt-send-back': [
    reason(1, 'dt_send_back', 'Route incomplete', 10),
    reason(2, 'dt_send_back', 'Technology missing', 20),
    reason(3, 'dt_send_back', 'Report quality', 30),
    reason(4, 'dt_send_back', 'Wrong site', 40),
    reason(5, 'dt_send_back', 'Measurements out of range', 50),
  ],
  'validation-return': [
    reason(6, 'validation_return', 'Letter missing', 10),
    reason(7, 'validation_return', 'Attachment missing', 20),
    reason(8, 'validation_return', 'Wrong attachment', 30),
    reason(9, 'validation_return', 'Other', 40, { needs_note: true }),
  ],
}
export const pickerReasons = (kind) => reasonsAdmin[kind]
  .filter((r) => r.active)
  .map(({ id, label, needs_note: needsNote }) => ({ id, label, needs_note: needsNote }))
export const rejectionCategoriesAdmin = {
  owners: OWNERS,
  categories: Object.values(REASONS).flat().map(({ code, authority, label, owner_role, owner }, i) => ({
    id: i + 1, code, authority, label, basket_role: owner_role, owner, sort: (i + 1) * 10, active: true, open_cases: code === 'ict_drive_test' ? 4 : 0,
  })),
}

