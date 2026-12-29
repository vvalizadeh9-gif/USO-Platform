// Two CPM files and what the second changed, as `GET /admin/cpm/comparisons` answers.
const T = 'هدف', S = 'اقماری'
const DAY = 86400000
const ago = (days) => new Date(Date.now() - days * DAY).toISOString()
const total = (type, before, added = 0, removed = 0, came = 0, left = 0) => ({ type, before, added, removed, moved_in: came, moved_out: left, now: before + added - removed + came - left })

export const comparisons = [
  {
    id: 12, import_id: 2, filename: 'CPM 1405-10.xlsx', at: ago(1), by: 'Mina Rahimi', previous: { filename: 'CPM 1405-09.xlsx' },
    sites: [total('New Site', 3567, 2, 1, 1), total('Add Tech', 606, 1), total('No Site ID', 193, 0, 0, 0, 1)],
    villages: [total(T, 6287, 1, 1, 1), total(S, 861, 0, 0, 0, 1)],
    other: [{ entity: 'site', field: 'stage', count: 1 }, { entity: 'village', field: 'ict', count: 1 }],
  },
  {
    id: 11, import_id: 1, filename: 'CPM 1405-09.xlsx', at: ago(31), by: 'Mina Rahimi', previous: null,
    sites: [{ ...total('New Site', 0), now: 3567 }], villages: [{ ...total(T, 0), now: 6287 }], other: [],
  },
]

let next = 0
const change = (more) => {
  next += 1
  return { id: next, entity: 'site', kind: 'value', site_code: 'KR0101', site_type: 'New Site', type: 'New Site', province: 'کرمان', village_code: null, village_name: null, field: null, old: null, new: null, note: null, state: 'taken', ...more }
}
const village = (more) => change({ entity: 'village', type: T, village_code: '1203400137', village_name: 'چاه مسافر', ...more })

export const changes = [
  change({ kind: 'added', site_code: 'KR0201' }),
  change({ kind: 'added', site_code: 'YZ0202', province: 'یزد' }),
  change({ kind: 'added', site_code: 'KR0101', site_type: 'Add Tech', type: 'Add Tech', note: 'This site has another type too', state: 'waiting' }),
  change({ kind: 'type', site_code: 'KR0204', old: 'No Site ID', new: 'New Site', note: 'Was No Site ID-1203400900' }),
  change({ kind: 'removed', site_code: 'KR0099', state: 'stays' }),
  change({ field: 'stage', old: 'طراحی', new: 'راه اندازی دائم' }),
  village({ kind: 'added', village_code: '1203400138', village_name: 'گلزار', state: 'waiting' }),
  village({ kind: 'type', village_code: '1203400139', village_name: 'باغ شاه', old: S, new: T, state: 'waiting' }),
  village({ kind: 'removed', site_code: 'KR0099', village_code: '1203400140', village_name: 'قلعه نو', state: 'stays' }),
  village({ field: 'ict', old: 'Pending', new: 'Approved' }),
]

export const waiting = [
  { id: 71, site_code: 'KR0101', change_type: 'site_type', field_name: 'site_type', old_value: 'New Site', new_value: 'Add Tech', detail: null, payload_json: null },
]
