// UEP-83: what the Drive test app reads beside the lists of workFixtures.js:
// a site in short, its history by round, the list of sites, the contractor's
// own drive tests and submissions. Shapes follow app/schemas/__init__.py and
// app/services/submissions/mine.py. Names, codes and dates are mock data.
const DAY = 86400000
const iso = (daysAgo) => new Date(Date.now() - daysAgo * DAY).toISOString()
const day = (daysAgo) => iso(daysAgo).slice(0, 10)

const PROVINCES = ['تهران', 'فارس', 'کرمان', 'خراسان رضوی', 'سیستان و بلوچستان']
const VILLAGES = ['چاه مسافر', 'گلزار', 'باغ شاه', 'قلعه نو', 'کهنوج', 'رابر', 'هنزا', 'گوغر']
const STEPS = ['hc_assign', 'hc_check', 'hc_decide', 'fixing', 'dt_assign', 'dt_test', 'dt_review', 'dt_done', 'submitted']

export const problemCategories = [
  { id: 1, name: 'Temp Power', owner_role_name: 'CPG Power', default_sla_days: 7 },
  { id: 2, name: 'CPG Project', owner_role_name: 'CPG Rollout PM', default_sla_days: 7 },
  { id: 3, name: 'Managed Service', owner_role_name: 'Managed Service', default_sla_days: 10 },
  { id: 4, name: 'NWG RND', owner_role_name: 'NWG Planning', default_sla_days: 14 },
]

const villagesOf = (id, count) => Array.from({ length: count }, (_, j) => ({
  id: id * 10 + j, code: String(31000 + id * 10 + j), name: VILLAGES[j % VILLAGES.length], is_new: false,
}))

function siteRow(i) {
  const step = STEPS[i % STEPS.length]
  return {
    work_item_id: 1 + i, site_code: `KR${1000 + i}`, province: PROVINCES[i % PROVINCES.length],
    rejected: i % 3 ? 0 : 1 + (i % 2), step, teams: step === 'fixing' ? ['Temp Power', 'CPG Project'] : [], changed_at: iso(i / 2),
  }
}

/** GET /hc/sites/history */
export function siteHistory(url) {
  const params = new URL(url).searchParams
  const [offset, limit, q] = [Number(params.get('offset') || 0), Number(params.get('limit') || 100), params.get('q') || '']
  const all = Array.from({ length: 240 }, (_, i) => siteRow(i)).filter((r) => r.site_code.includes(q))
  const rejected = all.filter((r) => r.rejected)
  const chosen = params.get('rejected') === 'true' ? rejected : all
  return { rows: chosen.slice(offset, offset + limit), total: chosen.length, rejected_total: rejected.length }
}

/** GET /hc/sites/:id/card */
export function siteCard(url) {
  const id = Number(url.split('/').at(-2))
  return { ...siteRow(3), work_item_id: id, site_code: `KR${1000 + id}`, site_type: 'New Site', technologies: ['2G', '4G'], villages: villagesOf(id, 3) }
}

const event = (kind, phase, round, daysAgo, more = {}) => ({ kind, phase, phase_round: round, at: iso(daysAgo), title: kind, ...more })

/** GET /hc/sites/:id/history: failed, fixed by two teams, checked again, out again. */
export const siteEvents = [
  event('routed', 'health_check', 2, 3, { subject: 'Temp Power', detail: 'CPG Power', actor: 'Sara PM' }),
  event('failed', 'health_check', 2, 4, { subject: '4G', detail: '4G: برق سایت قطع است', actor: 'پیشرو فن', aging: '2 days' }),
  event('assigned', 'health_check', 2, 6, { subject: 'پیشرو فن', actor: 'Sara PM' }),
  event('fixed', 'health_check', 1, 9, { subject: 'Managed Service', detail: 'Link is up again', actor: 'Ali' }),
  event('routed', 'health_check', 1, 14, { subject: 'Managed Service', actor: 'Sara PM' }),
  event('failed', 'health_check', 1, 15, { subject: '2G', detail: '2G: لینک انتقال قطع است', actor: 'پیشرو فن' }),
  event('assigned', 'health_check', 1, 17, { subject: 'پیشرو فن', actor: 'Sara PM' }),
  event('on_air', 'start', 1, 60),
]

const reportsOf = (villages) => villages.map((v) => ({ id: v.id, village_id: v.id, name: `SSV_${v.code}.pdf`, size: 1240000 }))

const testRow = (i, more) => {
  const villages = villagesOf(700 + i, 1 + (i % 6))
  return {
    work_item_id: 900 + i, assignment_id: 500 + i, drive_test_id: 700 + i, site_code: `DT${String(i).padStart(3, '0')}`,
    province: PROVINCES[i % PROVINCES.length], contractor_id: 1 + (i % 2), contractor: i % 2 ? 'ارتباط گستر' : 'پیشرو فن', batch: `DT-${500 + i}`,
    round: i % 5 ? 1 : 2, contractor_comment: i % 5 ? null : 'مسیر شمالی دوباره رانندگی شد', aging_days: 3 + i, sla_days: 14, late: 3 + i > 14,
    assigned_at: iso(3 + i), assigned_by: 'Sara PM', submitted_at: iso(i / 4), evidence_count: villages.length, outcome: null,
    technologies: ['2G', '4G'], villages, execution_date: day(2 + i), reports: reportsOf(villages), ...more,
  }
}
const TESTS = {
  review: Array.from({ length: 30 }, (_, i) => testRow(i)),
  with: Array.from({ length: 40 }, (_, i) => testRow(40 + i, { drive_test_id: null, submitted_at: null, reports: [], execution_date: null, aging_days: i })),
  reviewed: Array.from({ length: 24 }, (_, i) => testRow(80 + i, { outcome: i % 3 ? 'Approved' : 'Sent back', reviewed_at: iso(i) })),
}

/** GET /drive-test/tests?tab= */
export const driveTests = (url) => ({
  counts: { review: TESTS.review.length, with: TESTS.with.length, reviewed: TESTS.reviewed.length },
  rows: TESTS[new URL(url).searchParams.get('tab')] ?? TESTS.review,
})

const mineRow = (i, more) => ({
  work_item_id: i + 1, site_code: `KR-${String(i + 1).padStart(4, '0')}`, province: 'کرمان', site_type: 'New site',
  requested_technologies: ['2G', '3G', '4G'], on_air_date: day(90), sla_days: 14, days_since_assigned: Math.max(0, 20 - i),
  status: 'with_contractor', sent_back_comment: null, villages: villagesOf(i + 1, 2 + (i % 6)), ...more,
})
const TODO = [
  mineRow(0, { status: 'sent_back', sent_back_comment: 'The route did not cover the village centre.', villages: villagesOf(1, 8) }),
  ...Array.from({ length: 29 }, (_, i) => mineRow(i + 1)),
]
const SENT = Array.from({ length: 5 }, (_, i) => {
  const villages = villagesOf(41 + i, 2)
  return mineRow(40 + i, { drive_test_id: 1 + i, execution_date: day(7), submitted_at: iso(6), days_waiting: 6, villages, reports: reportsOf(villages) })
})

/** GET /drive-tests/my/queue?tab= and /drive-tests/my/counts */
export const myQueue = (url) => (new URL(url).searchParams.get('tab') === 'submitted' ? SENT : TODO)
export const myCounts = { todo: TODO.length, submitted: SENT.length }

/** GET /submissions/mine */
export const mySubmissions = {
  sites: Array.from({ length: 26 }, (_, i) => {
    const villages = villagesOf(300 + i, 1 + (i % 4)).map((v, j) => {
      const gone = i % 3 === 0 || (i % 3 === 1 && j === 0)
      return { id: v.id, code: v.code, name: v.name, state: gone ? 'submitted' : 'not_submitted', batch_number: gone ? 39 : null, letter_date: gone ? day(20) : null }
    })
    const submitted = villages.filter((v) => v.state === 'submitted').length
    return { work_item_id: 300 + i, site_code: `KR${3000 + i}`, site_type: 'New Site', province: 'کرمان', dt_date: day(30 + i), submitted, total: villages.length, villages }
  }),
  submitted: 13, next_batch_in: 3,
}
