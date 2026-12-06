// A Daybook as the server sends it (UEP-43b): Wed 2 Dec 2026, 14:58.
const delta = (text, worse = false) => ({ text, worse })

export const summaryPayload = (over = {}) => ({
  as_of: '2026-12-02',
  period: { key: 'day', from: '2026-12-02', to: '2026-12-02', label: 'Wed, 2 Dec 2026', rtl: false,
    prev: '2026-12-01', next: null, recorded: true },
  gauge: { title: '14:58', pct: 77, left: '2 h left in the working day', ticks: [0.1111, 0.2222],
    fill: 0.77, from: '08:00', to: '17:00', weekend: false },
  lens: 'contractor', filters: {}, contractor_view: true,
  tiles: [
    { key: 'dt', name: 'DT done', unit: 'sites', value: 12, usual: 9, delta: delta('+3'), provinces: 4 },
    { key: 'filed', name: 'Filed', unit: 'villages', value: 20, usual: 31, delta: delta('−35%', true), ict: 14, cra: 6 },
    { key: 'ict', name: 'ICT approved', unit: 'villages', value: 8, usual: 8, delta: delta('±0'), rejected: 2 },
    { key: 'cra', name: 'CRA approved', unit: 'villages', value: 0, usual: 3, delta: delta('−3', true), rejected: 0 },
  ],
  imports: [],
  rows: [
    { name: 'PCOM', dt: 7, filed: 12, approved: 6, rejected: 1, total: 26, delta: delta('+18%') },
    { name: 'Kavosh', dt: 5, filed: 8, approved: 2, rejected: 0, total: 15, delta: delta('×2.3') },
  ],
  quiet: [{ name: 'Mobin Net', waiting: '38 sites waiting DT', last_days: 6 }],
  idle: ['Old Co'],
  ...over,
})

export const feedPayload = (over = {}) => ({
  items: [
    { key: '1764681600000:fi:9', type: 'approved', authority: 'ICT', at: '2026-12-02T11:20:00Z', kind: 'letter',
      site_code: 'TH1001', letter: '1405/2310', contractor: 'PCOM', province: 'Tehran', by: 'Hossein',
      village_count: 3, villages: [{ id: 2310400, code: 'V1' }, { id: 2310437, code: 'V2' }, { id: 2310474, code: 'V3' }], more: 0 },
    { key: '1764681500000:dt:4', type: 'dt', authority: null, at: '2026-12-02T10:50:00Z', kind: 'dt',
      site_code: 'TH1002', letter: null, contractor: 'Kavosh', province: 'Alborz', by: 'Amir',
      village_count: 2, villages: [], more: 0 },
  ],
  latest_key: '1764681600000:fi:9', has_more: false, ...over,
})

export const drillPayload = (unit = 'villages') => ({
  unit, total: 1, villages: 1, sites: 1,
  items: [{ site_id: 'TH1001', village_id: 2310400, village_name: 'روستا', province: 'Tehran',
    contractor: 'PCOM', state: 'ICT approved', detail: 'Letter 1405/2310 · by Hossein', days: null, villages: 1 }],
})
