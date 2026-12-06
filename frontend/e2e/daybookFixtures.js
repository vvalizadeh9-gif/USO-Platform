// Roles Performance, Daybook (UEP-43b): payloads at production size -- thirty
// rows to group, thirty activities, Persian province names -- so "the page
// never scrolls, the two lists do" is tested with more rows than fit.
const delta = (text, worse = false) => ({ text, worse })

const PERIODS = {
  day: { key: 'day', from: '2026-12-02', to: '2026-12-02', label: 'Wed, 2 Dec 2026', rtl: false, prev: '2026-12-01', next: null, recorded: true },
  month: { key: 'month', from: '2026-11-22', to: '2026-12-21', label: 'آذر ۱۴۰۵', rtl: true, prev: '2026-10-23', next: null, recorded: true },
}
const GAUGES = {
  day: { title: '14:58', pct: 77, left: '2 h left in the working day', ticks: [0.1111, 0.2222, 0.3333, 0.4444, 0.5556, 0.6667, 0.7778, 0.8889], fill: 0.77, from: '08:00', to: '17:00', weekend: false },
  month: { title: 'Day 11 of 30', pct: 37, left: '19 days left', ticks: [0.2, 0.4333, 0.6667, 0.9], fill: 0.3667, from: '1 Azar', to: '30 Azar', weekend: false },
}

const NAMES = {
  contractor: ['PCOM', 'Ariana Telecom', 'Kavosh', 'Pars Link', "Tose'e", 'Mobin Net'],
  coordinator: ['Hossein', 'Zohreh', 'Amir', 'Maryam'],
  province: ['تهران', 'البرز', 'قم', 'مرکزی', 'آذربایجان شرقی', 'آذربایجان غربی', 'اردبیل', 'زنجان', 'خراسان رضوی',
    'خراسان شمالی', 'خراسان جنوبی', 'سمنان', 'فارس', 'بوشهر', 'کهگیلویه و بویراحمد', 'اصفهان', 'چهارمحال و بختیاری',
    'یزد', 'خوزستان', 'لرستان', 'گیلان', 'مازندران', 'گلستان', 'قزوین', 'کرمان', 'هرمزگان', 'سیستان و بلوچستان',
    'کرمانشاه', 'کردستان', 'همدان', 'ایلام'],
  region: ['Tehran', 'Azar', 'Khorasan', 'Fars', 'Isfahan', 'Khuzestan', 'Gilan', 'Kerman', 'Kermanshah'],
}

export function summary(url) {
  const q = new URL(url).searchParams
  const period = q.get('period') === 'month' ? 'month' : 'day'
  const lens = q.get('lens') || 'contractor'
  const own = lens === 'province'
  const names = NAMES[lens]
  const rows = names.slice(0, Math.max(names.length - 3, 4)).map((name, i) => {
    const k = names.length - i
    return { name, dt: k, filed: k * 2, approved: k + 1, rejected: i % 4 === 0 ? 1 : 0, total: k * 4 + 1,
      delta: i % 5 === 4 ? delta('−31%', true) : delta(i % 2 ? '+12%' : '×2.3') }
  })
  const quiet = names.slice(-3, -1).map((name, i) => ({ name, waiting: `${12 + i} sites waiting DT`, last_days: 4 + i }))
  return {
    as_of: '2026-12-02', period: PERIODS[period], gauge: GAUGES[period], lens, filters: Object.fromEntries(
      ['contractor', 'coordinator', 'province', 'region'].filter((k) => q.get(k)).map((k) => [k, q.get(k)])),
    contractor_view: !own,
    tiles: [
      { key: 'dt', name: 'DT done', unit: 'sites', value: 132, usual: 90, delta: delta('+47%'), provinces: 14 },
      { key: 'filed', name: 'Filed', unit: 'villages', value: 240, usual: 310, delta: delta('−23%', true), ict: 150, cra: 90 },
      { key: 'ict', name: 'ICT approved', unit: 'villages', value: 98, usual: 98, delta: delta('±0%'), rejected: 9 },
      { key: 'cra', name: 'CRA approved', unit: 'villages', value: 61, usual: 40, delta: delta('+53%'), rejected: 0 },
    ],
    imports: [{ source: 'CPM import', day: '2026-12-02', changes: 312, text: 'CPM import · 2 Dec · 312 changes' }],
    rows, quiet, idle: names.slice(-1),
  }
}

const item = (i) => {
  const kinds = ['letter', 'village', 'dt']
  const kind = kinds[i % 3]
  const type = kind === 'dt' ? 'dt' : ['approved', 'filed', 'rejected'][i % 3]
  return {
    key: `${1764681600000 - i * 60000}:ev:${i}`, type, authority: kind === 'dt' ? null : (i % 2 ? 'CRA' : 'ICT'),
    at: new Date(1764681600000 - i * 600000).toISOString(), kind,
    site_code: `TH${1000 + i}`, letter: kind === 'letter' ? `1405/${2300 + i}` : null,
    contractor: NAMES.contractor[i % 6], province: NAMES.province[i % 31], by: i % 2 ? 'Hossein' : null,
    village_count: kind === 'letter' ? 18 : kind === 'dt' ? 2 : 1,
    villages: kind === 'dt' ? [] : Array.from({ length: kind === 'letter' ? 15 : 1 }, (_, j) => ({ id: 2310000 + i * 40 + j, code: String(2310000 + i * 40 + j) })),
    more: kind === 'letter' ? 3 : 0,
  }
}

export const feed = () => ({ items: Array.from({ length: 30 }, (_, i) => item(i)), latest_key: item(0).key, has_more: true })
export const feedNew = () => ({ count: 0 })
export const drill = () => ({
  unit: 'villages', total: 40, villages: 40, sites: 22,
  items: Array.from({ length: 40 }, (_, i) => ({ site_id: `TH${1000 + i}`, village_id: 2310000 + i, village_name: `روستای ${i + 1}`,
    province: NAMES.province[i % 31], contractor: NAMES.contractor[i % 6], state: 'ICT approved', detail: 'Letter 1405/2310 · by Hossein', days: null })),
})
