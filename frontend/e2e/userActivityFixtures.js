// Admin › User activity (UEP-124), as the server answers it: 24 people of
// every role. "Now" is Wed 2 Dec 2026 in Tehran.
const TODAY = '2026-12-02'
const DAY = 864e5
const at = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10)

/** [name, role, actions on a usual day, days since the last visit] */
const PEOPLE = [
  ['Farid Moradi', 'Coordinator', 24, 0], ['Hossein Karimi', 'Coordinator', 15, 0], ['Zohreh Ahmadi', 'Coordinator', 31, 0],
  ['Sara Ahmadi', 'Coordinator', 8, 2], ['Reza Jafari', 'Coordinator', 6, 12],
  ['Alireza Hosseinzadeh', 'RegionalManager', 5, 0], ['نوبخت', 'RegionalManager', 4, 1], ['Parviz Sadeghi', 'RegionalManager', 3, 4],
  ['Leila Rahimi', 'RegionalManager', 7, 0], ['Fatemeh Nouri', 'RegionalManager', 2, 19],
  ['Pishro Fan', 'Contractor', 22, 0], ['Zagros Netco', 'Contractor', 16, 0], ['Kavir Towers', 'Contractor', 18, 0], ['Arvand Tel', 'Contractor', 11, 0],
  ['Sahand Net', 'Contractor', 5, 0], ['Novin Rasa', 'Contractor', 6, 9], ['Tavan Ertebat', 'Contractor', 9, 1], ['Alpha Tel', 'Contractor', 3, 34],
  ['Toseh Asr', 'Contractor', 0, null],
  ['Vahid', 'PM', 12, 0], ['GM office', 'Viewer', 2, 1], ['Finance office', 'Viewer', 1, 8],
  ['Power team', 'CpgPower', 4, 3], ['Managed service team', 'ManagedService', 0, 6],
]
const DOES = [['dt', 'Approved a drive test', 'TH1020'], ['acc', 'Sent an acceptance filing', '2310044'], ['hc', 'Assigned a fix', null], ['out', 'Exported a list', null]]
const KINDS = [['dt', 'Drive test'], ['hc', 'Health check'], ['acc', 'ICT and CRA'], ['out', 'Files and reports'], ['other', 'Other work']]

const actionsOn = ([, , size, ago], i, back) => {
  if (ago === null || back < ago || (back + i) % 7 === 4) return 0
  return size && Math.round(size * (0.4 + ((back * 5 + i * 3) % 9) / 7))
}
const signinOn = ([, , , ago], i, back) => (ago === null || back < ago || (back + i) % 9 === 6 ? 0 : 1)

/** The answer of GET /admin/activity/summary. */
export function summary(url) {
  const q = new URL(url).searchParams
  const range = q.get('range') || '7'
  const to = range === 'custom' ? q.get('to') : TODAY
  const from = range === 'custom' ? q.get('from') : at(TODAY, 1 - Number(range))
  const count = (Date.parse(to) - Date.parse(from)) / DAY + 1
  const days = Array.from({ length: count }, (_, i) => at(from, i))
  const back = (day) => (Date.parse(TODAY) - Date.parse(day)) / DAY
  return {
    from, to, today: TODAY, max_days: 92, quiet_days: 7, days: days.map((date) => ({ date })),
    rows: PEOPLE.map((person, i) => ({
      user_id: i + 1, name: person[0], role: person[1], ago: person[3],
      last_seen: person[3] === null ? null : `${at(TODAY, -person[3])}T11:22:00+03:30`,
      cells: days.map((day) => actionsOn(person, i, back(day))), signins: days.map((day) => signinOn(person, i, back(day))),
    })),
  }
}

/** The answer of GET /admin/activity/feed. */
export function feed(url) {
  const q = new URL(url).searchParams
  const id = Number(q.get('user_id'))
  const { days, rows } = summary(`http://uep/?range=custom&from=${q.get('from')}&to=${q.get('to')}`)
  const row = rows[id - 1]
  const all = days.flatMap(({ date }, d) => Array.from({ length: row.cells[d] }, (_, i) => {
    const [kind, action, record] = DOES[(d + i) % DOES.length]
    return { id: d * 100 + i, day: date, time: `${String(9 + Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 9).padStart(2, '0')}`, action, record, kind }
  })).reverse()
  return {
    user_id: id, name: row.name, role: row.role, from: q.get('from'), to: q.get('to'), came: row.signins.some(Boolean) ? '08:12' : null, total: all.length,
    kinds: KINDS.map(([key, name]) => ({ key, name, count: all.filter((item) => item.kind === key).length })),
    items: all.slice(0, 200).map(({ kind: _, ...item }) => item),
  }
}
