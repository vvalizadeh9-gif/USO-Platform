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
  change({ kind: 'removed', site_code: 'KR0099', state: 'taken' }),
  change({ field: 'stage', old: 'طراحی', new: 'راه اندازی دائم' }),
  village({ kind: 'added', village_code: '1203400138', village_name: 'گلزار', state: 'waiting' }),
  village({ kind: 'type', village_code: '1203400139', village_name: 'باغ شاه', old: S, new: T, state: 'waiting' }),
  village({ kind: 'removed', site_code: 'KR0099', village_code: '1203400140', village_name: 'قلعه نو', state: 'taken' }),
  village({ field: 'ict', old: 'Pending', new: 'Approved' }),
]

const line = (what, from, to) => ({ what, from, to })
const effect = (icon, tone, text) => ({ icon, tone, text })
const home = (code, name, status, ict = null, cra = null) => ({ code, name, status, ict, cra })
const site = (code, more) => ({
  id: `${code}|New Site`, site_code: code, site_type: 'New Site', province: 'کرمان', contractor: null, stage: 'design', since: null, asks: false, answer: null, requests: [], restore_id: null,
  villages: [], villages_from: 1, villages_to: 1, also: [], short: 'Updated', effects: [effect('tick', 'good', 'UEP has the new values. Nothing was tested yet, so nothing is lost.')], can_retest: false, retest_why: null, ...more,
})

/** The same file by stage, as `GET /admin/cpm/comparisons/:id/sites` answers. */
export const sites = [
  site('KR0101', {
    contractor: 'Contractor A', stage: 'on_air', since: '1405/07/21', asks: true, requests: [71, 72], lines: [line('Technology', '2G3G', '2G3G4G'), line('Villages', '1', '2')],
    villages: [home('1203400138', 'گلزار', 'new'), home('1203400137', 'چاه مسافر', 'same', 'Approved', 'Pending')], villages_to: 2, also: [line('Stage', 'طراحی', 'راه اندازی دائم')],
    short: 'Back to drive test', effects: [effect('letter', 'wait', 'ICT and CRA must approve 4G'), effect('tick', 'good', 'Approvals of the other villages stay')], can_retest: true, retest_why: '4G and 1 new village were not tested yet.',
  }),
  site('YZ0303', {
    province: 'یزد', stage: 'on_air', asks: true, requests: [73], lines: [line('Villages', '2', '1')], villages: [home('1203400141', 'ده بالا', 'gone', 'Approved', 'Approved'), home('1203400142', 'ده پایین', 'same', 'Approved', 'Approved')], villages_from: 2,
    short: 'Approvals move to history', effects: [effect('minus', 'bad', '1 village leaves the counts'), effect('history', '', 'Letters and results stay in the history')],
  }),
  site('KR0201', { lines: [line('New site', null, 'New Site, 1 village')], short: 'Added', effects: [effect('plus', 'good', 'Added to UEP with its villages')] }),
  site('KR0204', { stage: 'survey', lines: [line('Site ID', 'No site ID', 'KR0204')], short: 'Got its site ID' }),
  site('KR0099', { stage: 'tower', restore_id: 80, lines: [line('Removed', 'New Site, 1 village', 'Not in the CPM')], villages: [home('1203400140', 'قلعه نو', 'gone')], villages_to: 0, short: 'Removed, can be brought back', effects: [effect('minus', '', 'Removed from UEP. Its history is kept.')] }),
]
