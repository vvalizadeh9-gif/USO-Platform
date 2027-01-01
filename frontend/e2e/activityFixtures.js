// Insights › Activity (UEP-78), as the server answers it: production-size
// lists and names, so "the page never scrolls, the table and the list do" is
// tested with more rows than fit. "Now" is Wed 2 Dec 2026, 14:58 in Tehran.
const PERIODS = {
  day: { from: '2026-12-02', to: '2026-12-02', label: 'Wed, 2 Dec 2026', current: true, prev: '2026-12-01', next: null },
  week: { from: '2026-11-28', to: '2026-12-04', label: '28 Nov to 4 Dec 2026', current: true, prev: '2026-11-21', next: null },
  last7: { from: '2026-11-26', to: '2026-12-02', label: '26 Nov to 2 Dec 2026', current: true, prev: '2026-11-25', next: null },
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
  rm: same(['Alireza Hosseini', 'Parviz Sadeghi', 'Leila Rahimi', 'Mina Nobakht']),
  province: PROVINCES,
}
const NOBODY = { contractor: 'No contractor', coordinator: 'No coordinator', rm: 'No regional manager', province: 'No province' }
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

/** The computer's table (UEP-124): the same counts with their last 14 days. */
const ADAY = 864e5
const dayBefore = (to, n) => new Date(Date.parse(to) - n * ADAY).toISOString().slice(0, 10)
export function table(url) {
  const q = new URL(url).searchParams
  const key = q.get('period') || 'day'
  const friday = isFriday(q)
  const custom = key === 'custom' && { from: q.get('from'), to: q.get('to'), label: `${q.get('from')} to ${q.get('to')}`, current: q.get('to') === '2026-12-02', prev: null, next: null }
  const work = q.get('work') || 'all'
  const shape = new URL(url)
  shape.searchParams.set('period', { last7: 'week', custom: 'week' }[key] ?? key)
  const base = summary(shape)
  const figures = ({ dt, filed, ict, cra }) => ({
    dt, dt_villages: dt * 2, filed, filed_ict: filed - cra, filed_cra: cra, ict, ict_rejected: Math.floor(ict / 6), cra, cra_rejected: Math.floor(cra / 9),
  })
  const rows = base.rows.map((row, i) => ({
    ...row, ...figures(row), last: row.dt ? `2026-12-0${i % 2 ? 1 : 2}T0${7 - (i % 5)}:12:00+00:00` : null,
    days: Array.from({ length: 14 }, (_, d) => (row.dt && d !== 2 && d !== 9 ? ((d * 7 + i * 3) % 11) + 1 : 0)),
  }))
  const totals = Object.fromEntries(Object.keys(rows[0]).filter((k) => typeof rows[0][k] === 'number').map((k) => [k, sum(rows, k)]))
  const period = { key, today: '2026-12-02', first: '2026-09-23', ...(friday ? PAST : custom || PERIODS[key]) }
  const last = period.to > period.today ? period.today : period.to
  return {
    ...base, work, totals, rows, period: { ...period, last }, lenses: base.lenses,
    days: Array.from({ length: 14 }, (_, d) => dayBefore(last, 13 - d)),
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

/** A step keeps its own number, as the server's list does. */
function only(counts, step) {
  const keep = { dt: ['dt', 'dt_villages'], filed: ['filed', 'filed_ict', 'filed_cra'], ict: ['ict'], cra: ['cra'], rejected: ['ict_rejected', 'cra_rejected'] }[step]
  return Object.fromEntries(Object.entries(counts).map(([key, n]) => [key, !keep || keep.includes(key) ? n : 0]))
}

export function feed(url) {
  const q = new URL(url).searchParams
  const friday = isFriday(q)
  const type = q.get('type')
  const step = q.get('step')
  const work = q.get('work')
  const before = q.get('before')
  const all = friday ? [] : Array.from({ length: 48 }, (_, i) => item(i, q.get('period') === 'day' ? 6e5 : 6e6))
    .filter((e) => !type || (OF_TYPE[type].includes(e.type) && (!['ict', 'cra'].includes(type) || e.authority === type.toUpperCase())))
    .filter((e) => !work || (work === 'dt' ? e.type === 'dt' : e.authority === work.toUpperCase()))
    .filter((e) => !step || (step === 'ict' || step === 'cra' ? e.type === 'approved' && e.authority === step.toUpperCase() : e.type === step))
  const rest = before ? all.slice(all.findIndex((e) => e.key === before) + 1) : all
  const old = ['day', 'week', 'month'].includes(q.get('period'))
  const { totals, rows } = old ? summary(url) : table(url)
  const member = Object.keys(MEMBERS).map((lens) => q.get(lens)).find(Boolean)
  return {
    items: rest.slice(0, 30), has_more: rest.length > 30, total: all.length, latest_key: all[0]?.key ?? `${NOW}::0`,
    counts: only({ ...totals, ...rows.find((row) => row.key === member) }, step),
  }
}

export const feedNew = () => ({ count: 2 })
