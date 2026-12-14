// A GET /explorer/sites/{id} response for tests, shaped like the server's.

export const side = (status, over = {}) => ({
  status,
  phase: { approved: 'decided', rejected: 'rejected', pending: 'with_coordinator' }[status],
  filed_date: null,
  decided_date: null,
  days: null,
  round: 1,
  filed: true,
  refiled: false,
  ...over,
})

export const village = (code, ict, cra, over = {}) => ({
  id: Number(code.replace(/\D/g, '')),
  code,
  name: `روستای ${code}`,
  ict,
  cra,
  ...over,
})

/** Three villages: one approved, one rejected on ICT, one re-filed. */
export const VILLAGES = [
  village('V10001', side('approved', { decided_date: '2026-10-04', filed_date: '2026-09-30', days: 4 }), side('approved', { decided_date: '2026-10-06' })),
  village('V10002', side('rejected', { decided_date: '2026-10-02' }), side('pending', { filed_date: '2026-10-07', days: 7 })),
  village('V10003', side('pending', { filed_date: '2026-10-10', days: 4, round: 2, refiled: true }), side('pending', { phase: 'not_filed', filed: false, days: 14, round: null })),
]

const countOf = (villages, key) => {
  const out = { approved: 0, pending: 0, rejected: 0 }
  for (const v of villages) out[v[key].status] += 1
  return out
}

const lanesOf = (villages) => Object.fromEntries(['ict', 'cra'].map((k) => [k, {
  approved: villages.filter((v) => v[k].status === 'approved').length,
  total: villages.length,
  done_on: null,
}]))

/** Two CPM village changes: an addition applied, a removal ignored. */
export const HISTORY = [
  { date: '2026-11-18', kind: 'removed', villages: [{ code: 'V10002', name: 'روستای V10002' }], status: 'ignored', decided_by: 'Sara Ahmadi', decided_at: '2026-11-19' },
  { date: '2026-10-01', kind: 'added', villages: [{ code: 'V10003', name: 'روستای V10003' }], status: 'applied', decided_by: 'Sara Ahmadi', decided_at: '2026-10-02' },
]

export function record({ villages = VILLAGES, ...over } = {}) {
  return {
    id: 7,
    site_code: 'W4318',
    // The badge is the open journey step: Sent to ICT here (UEP-28 §B1).
    status: { step: 'sent_to_ict', state: 'in_progress' },
    general: {
      on_air_date: '2026-09-02',
      dt_date: '2026-09-30',
      site_contractor: 'سازه گستر',
      dt_contractor: 'آریا موج',
      requested_technology: ['3G', '4G'],
      province: 'کرمان',
      site_type: 'New Site',
      hadaf_villages: villages.length,
      referral_date: '2026-08-01',
      cpm_stage: 'راه_اندازی_دائم',
      power_status: null,
    },
    journey: {
      steps: [
        { key: 'on_air', state: 'done', date: '2026-09-02', gap_days: null },
        { key: 'health_check', state: 'done', date: '2026-09-09', gap_days: 7 },
        { key: 'assigned', state: 'done', date: '2026-09-16', gap_days: 7 },
        { key: 'dt_done', state: 'done', date: '2026-09-30', gap_days: 14 },
        { key: 'sent_to_ict', state: 'in_progress', date: null, gap_days: 14 },
        { key: 'acceptance', state: 'upcoming', date: null, gap_days: null },
      ],
      aging: {
        total_days: 35,
        oldest_pending: { authority: 'CRA', days: 14, villages: 2 },
      },
      lanes: lanesOf(villages),
      sent_to_ict: [],
    },
    acceptance_started: true,
    villages,
    counts: { ict: countOf(villages, 'ict'), cra: countOf(villages, 'cra') },
    village_history: HISTORY,
    workflow: { current_stage: 'DT Done', active_drive_test_id: 3, dt_submission_date: '2026-09-30' },
    ...over,
  }
}

/** `n` villages, every one pending on both sides, waiting `i` days. */
export const manyVillages = (n) =>
  Array.from({ length: n }, (_, i) =>
    village(`V2${String(i).padStart(4, '0')}`, side('pending', { filed_date: '2026-10-01', days: i }), side('approved', { decided_date: '2026-10-02' })),
  )

// --------------------------------------------------------------------------
// The list: GET /explorer/sites, /explorer/sites/filters and /{id}/villages
// --------------------------------------------------------------------------
const PROVINCES = ['کرمان', 'تهران', 'فارس']
const CONTRACTORS = [{ id: 5, name: 'آریا موج' }, { id: 6, name: 'رعد' }]

/** Row `i` of a mock list: varied type, technology, villages and contractor. */
export const siteRow = (i, over = {}) => ({
  id: i,
  site_code: `W${String(4000 + i)}`,
  province: PROVINCES[i % PROVINCES.length],
  type: i % 4 === 0 ? 'Add Tech' : 'New Site',
  requested_technology: i % 3 === 0 ? ['3G', '4G'] : ['4G'],
  hadaf_villages: i % 5,
  dt_contractor: i % 7 === 0 ? null : CONTRACTORS[i % 2],
  village_match: null,
  stage: ['health_check', 'assigned', 'dt_done', 'sent_to_ict', 'acceptance', 'done'][i % 6],
  stage_days: i % 6 === 5 ? null : i % 20,
  stage_late: i % 6 === 2 && i % 20 > 15,
  ...over,
})

/** One page of `total` rows, `limit` at a time; the cursor is the next offset. */
export function sitesPage({ total = 120, limit = 50, cursor = null, q = '' } = {}) {
  const from = cursor ? Number(cursor) : 0
  const all = Array.from({ length: total }, (_, i) => siteRow(i + 1))
  const matching = q ? all.filter((r) => r.site_code.toLowerCase().includes(q.toLowerCase())) : all
  const items = matching.slice(from, from + limit)
  const next = from + limit < matching.length ? String(from + limit) : null
  return { items, total: matching.length, next_cursor: next }
}

export const FILTER_OPTIONS = {
  provinces: PROVINCES.map((name, i) => ({ id: i + 1, name })),
  types: ['Add Tech', 'New Site'],
  technologies: ['3G', '4G'],
  dt_contractors: CONTRACTORS,
}

export const siteVillages = (n = 3) =>
  Array.from({ length: n }, (_, i) => ({ code: `V1000${i + 1}`, name: `روستای ${i + 1}` }))
