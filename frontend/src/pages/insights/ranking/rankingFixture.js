// A small ranking payload: three weekly steps, every group.
const zeros = [0, 0, 0]

export function person(name, over = {}) {
  const { counts = {}, approved = {}, remaining = {} } = over
  return {
    id: name, name, initial: name[0],
    counts: { dt: zeros, ot: zeros, ict: zeros, cra: zeros, both: zeros, rej: zeros, ...counts },
    approved: { ict: zeros, cra: zeros, both: zeros, ...approved },
    remaining: { ict: zeros, cra: zeros, both: zeros, ...remaining },
  }
}

export const RULES = [
  { item_key: 'dt', points: 1, enabled: true },
  { item_key: 'ot', points: 1, enabled: true },
  { item_key: 'ict', points: 2, enabled: true },
  { item_key: 'cra', points: 2, enabled: true },
  { item_key: 'both', points: 5, enabled: true },
  { item_key: 'rej', points: -2, enabled: true },
]

export const STEPS = [
  { label: 'W1', start: '2026-10-03', end: '2026-10-09' },
  { label: 'W2', start: '2026-10-10', end: '2026-10-16' },
  { label: 'W3', start: '2026-10-17', end: '2026-10-23' },
]

/** A leads on DT; B overtakes A on ICT in step 3; C has the most rejections. */
export const contractors = [
  person('Contractor A', {
    counts: { dt: [4, 8, 20], ict: [0, 1, 1], both: [0, 0, 1], rej: [0, 0, 0] },
    approved: { ict: [0, 1, 1], both: [0, 0, 1] },
    remaining: { ict: [4, 7, 9], cra: [4, 8, 10], both: [4, 8, 9] },
  }),
  person('Contractor B', {
    counts: { dt: [3, 6, 8], ict: [0, 2, 6], both: [0, 0, 1], rej: [0, 0, 0] },
    approved: { ict: [0, 2, 6], both: [0, 0, 1] },
    remaining: { ict: [3, 4, 2], cra: [3, 6, 8], both: [3, 6, 7] },
  }),
  person('Contractor C', {
    counts: { dt: [1, 2, 3], rej: [0, 1, 2] },
    remaining: { ict: [1, 2, 3], cra: [1, 2, 3], both: [1, 2, 3] },
  }),
  person('Contractor D'),
]

export function rankingPayload(over = {}) {
  return {
    steps: STEPS, total: true,
    groups: {
      contractor: contractors,
      coordinator: [person('Coordinator 1', { counts: { dt: [2, 3, 4] }, approved: { ict: [2, 3, 4], both: [2, 3, 4] } }), person('Coordinator 2')],
      regional_manager: [person('Manager 1', { approved: { ict: [1, 1, 5], both: [1, 1, 5] } }), person('Manager 2', { approved: { ict: [3, 3, 3], both: [3, 3, 3] } })],
    },
    rules: RULES, can_edit_rules: true, ...over,
  }
}

export function drillPayload(params) {
  const items = [
    { site_id: 'S-1', village_id: 'v1', village_name: 'روستا', province: 'تهران', contractor: 'Contractor A', state: 'DT done', days: null },
    { site_id: 'S-2', village_id: 'v2', village_name: 'روستا', province: 'تهران', contractor: 'Contractor A', state: 'DT done', days: null },
  ]
  return { unit: 'villages', total: items.length, villages: 2, sites: 2, items, params }
}
