// Insights › Activity (UEP-78), as the server answers it: production-size
// lists and names, so "the page never scrolls, the table and the list do" is
// tested with more rows than fit. "Now" is Wed 2 Dec 2026, 14:58 in Tehran.
const PERIODS = {
  day: { from: '2026-12-02', to: '2026-12-02', label: 'Wed, 2 Dec 2026', current: true, prev: '2026-12-01', next: null },
  week: { from: '2026-11-28', to: '2026-12-04', label: '28 Nov to 4 Dec 2026', current: true, prev: '2026-11-21', next: null },
  month: { from: '2026-11-22', to: '2026-12-21', label: 'Azar 1405', current: true, prev: '2026-10-23', next: null },
}
const PAST = { from: '2026-11-27', to: '2026-11-27', label: 'Fri, 27 Nov 2026', current: false, prev: '2026-11-26', next: '2026-11-28' }

const PROVINCES = {
  'تهران': 'Tehran', 'البرز': 'Alborz', 'قم': 'Qom', 'مرکزی': 'Markazi', 'آذربایجان شرقی': 'East Azerbaijan',
  'آذربایجان غربی': 'West Azerbaijan', 'اردبیل': 'Ardabil', 'زنجان': 'Zanjan', 'خراسان رضوی': 'Razavi Khorasan',
  'خراسان شمالی': 'North Khorasan', 'خراسان جنوبی': 'South Khorasan', 'سمنان': 'Semnan', 'فارس': 'Fars', 'بوشهر': 'Bushehr',
  'کهگیلویه و بویراحمد': 'Kohgiluyeh & Boyer-Ahmad', 'اصفهان': 'Isfahan', 'چهارمحال و بختیاری': 'Chaharmahal & Bakhtiari',
  'یزد': 'Yazd', 'خوزستان': 'Khuzestan', 'لرستان': 'Lorestan', 'گیلان': 'Gilan', 'مازندران': 'Mazandaran', 'گلستان': 'Golestan',
  'قزوین': 'Qazvin', 'کرمان': 'Kerman', 'هرمزگان': 'Hormozgan', 'سیستان و بلوچستان': 'Sistan & Baluchestan',
  'کرمانشاه': 'Kermanshah', 'کردستان': 'Kurdistan', 'همدان': 'Hamadan', 'ایلام': 'Ilam',
}
const isFriday = (q) => q.get('from') === PAST.from && (q.get('period') || 'day') === 'day'
const same = (names) => Object.fromEntries(names.map((name) => [name, name]))
const MEMBERS = {
  contractor: same(['Kavir Towers', 'Zagros Netco', 'Pishro Fan', 'Arvand Tel']),
  coordinator: same(['Farid', 'Hossein', 'Zohreh']),
  province: PROVINCES,
}
const NOBODY = { contractor: 'No contractor', coordinator: 'No coordinator', province: 'No province' }
const METRICS = ['dt', 'filed', 'ict', 'cra']
const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0)

export function summary(url) {
  const q = new URL(url).searchParams
  const own = q.get('lens') === 'province' && q.get('own') === '1'
  const lens = q.get('lens') || 'contractor'
  const key = q.get('period') || 'day'
  const friday = isFriday(q)
  const scale = { day: 1, week: 5, month: 21 }[key]
  const members = Object.entries(MEMBERS[lens]).slice(0, own ? 5 : undefined)
  const rows = members.map(([name, label], i) => {
    const k = friday || i === members.length - 1 ? 0 : (members.length - i) * scale
    return { key: name, label, dt: k, filed: k * 3, ict: k * 2, cra: Math.floor(k / 2) }
  })
  if (!own && !friday) rows.push({ key: NOBODY[lens], label: NOBODY[lens], dt: 1, filed: 0, ict: 0, cra: 0, nobody: true })
  const [dt, filed, ict, cra] = METRICS.map((metric) => sum(rows, metric))
  return {
    period: { key, today: '2026-12-02', ...(friday ? PAST : PERIODS[key]) },
    lens, lenses: own ? ['province'] : Object.keys(MEMBERS), rows,
    totals: { dt, dt_villages: dt * 2, filed, filed_ict: filed - cra, filed_cra: cra, ict, ict_rejected: friday ? 0 : 9, cra, cra_rejected: 0 },
  }
}

const NOW = Date.parse('2026-12-02T11:28:00Z')
const TYPES = [['approved', 'ICT', 18], ['filed', 'CRA', 1], ['dt', null, 2], ['rejected', 'ICT', 3], ['approved', 'CRA', 1]]
const OF_TYPE = { dt: ['dt'], filed: ['filed'], ict: ['approved', 'rejected'], cra: ['approved', 'rejected'] }

function item(i, step) {
  const [type, authority, size] = TYPES[i % TYPES.length]
  const at = NOW - i * step
  return {
    key: `${at}:ev:${1000 - i}`, type, authority, at: new Date(at).toISOString(), site_code: `TH${1000 + i}`,
    work_item_id: type === 'dt' ? 500 + i : null, letter: type === 'dt' || size === 1 ? null : `1405/${2300 + i}`,
    contractor: Object.keys(MEMBERS.contractor)[i % 4], province: Object.values(PROVINCES)[(i * 7) % 31], by: 'Hossein',
    villages: Array.from({ length: size }, (_, j) => ({ id: i * 40 + j, code: j === 2 ? null : String(2310000 + i * 40 + j), work_item_id: 500 + i })),
  }
}

export function feed(url) {
  const q = new URL(url).searchParams
  const friday = isFriday(q)
  const type = q.get('type')
  const before = q.get('before')
  const all = friday ? [] : Array.from({ length: type ? 160 : 48 }, (_, i) => item(i, q.get('period') === 'day' ? 6e5 : 6e6))
    .filter((e) => !type || (OF_TYPE[type].includes(e.type) && (!['ict', 'cra'].includes(type) || e.authority === type.toUpperCase())))
  const rest = before ? all.slice(all.findIndex((e) => e.key === before) + 1) : all
  const { totals, rows } = summary(url)
  const member = Object.keys(MEMBERS).map((lens) => q.get(lens)).find(Boolean)
  return {
    items: rest.slice(0, 30), has_more: rest.length > 30, total: all.length, latest_key: all[0]?.key ?? `${NOW}::0`,
    counts: { ...totals, ...rows.find((row) => row.key === member) },
  }
}

export const feedNew = () => ({ count: 2 })
