// Roles Performance, Status (UEP-43a): payloads at production size -- long
// reason lists, Persian province names -- so "the page never scrolls, the
// lists do" is tested with more rows than three cards can show.

const row = (group, tone, reason, owner, villages, oldest_days, extra = {}) => ({
  group, tone, reason, owner, owner_role: owner, villages, sites: Math.ceil(villages / 2.1),
  oldest_days, over_sla: 0, note: null, ...extra,
})

const tile = (key, label, villages, base, base_label, authority = null) => ({
  key, label, authority, villages, sites: Math.round(villages / 2.1), base, base_label,
  pct: base ? Math.round((villages / base) * 1000) / 10 : null,
})

const PROVINCES = ['قزوین', 'تهران', 'اصفهان', 'خراسان رضوی', 'سیستان و بلوچستان', 'کهگیلویه و بویراحمد',
  'چهارمحال و بختیاری', 'آذربایجان غربی', 'هرمزگان', 'کرمانشاه', 'لرستان', 'گلستان']

const owners = (rows) => {
  const by = new Map()
  for (const r of rows) {
    const o = by.get(r.owner) ?? { owner: r.owner, owner_role: r.owner_role, villages: 0, sites: 0,
      oldest_days: null, over_sla: 0, reasons: [], tones: {} }
    o.villages += r.villages
    o.sites += r.sites
    o.oldest_days = Math.max(o.oldest_days ?? 0, r.oldest_days ?? 0) || null
    o.over_sla += r.over_sla
    o.reasons.push(r.reason)
    o.tones[r.tone] = (o.tones[r.tone] ?? 0) + r.villages
    by.set(r.owner, o)
  }
  return [...by.values()].sort((a, b) => b.villages - a.villages)
}

const groupsOf = (rows) => {
  const out = []
  for (const r of rows) {
    const g = out.find((x) => x.group === r.group)
    if (g) g.villages += r.villages
    else out.push({ group: r.group, villages: r.villages })
  }
  return out
}

const column = (rows, base, baseLabel, baseVillages) => {
  const villages = rows.reduce((a, r) => a + r.villages, 0)
  return {
    pending: { villages, sites: Math.round(villages / 2.1) },
    base: { key: base, label: baseLabel, villages: baseVillages, sites: Math.round(baseVillages / 2.1) },
    share: Math.round((villages / baseVillages) * 1000) / 10,
    groups: groupsOf(rows), rows, owners: owners(rows),
  }
}

const DT_ROWS = [
  row('In progress', 'progress', 'With contractor', 'Contractor', 820, 63),
  row('In progress', 'progress', 'Health check', 'Contractor', 640, 12),
  row('In progress', 'progress', 'Ready for drive test', 'Contractor', 410, 21),
  row('In progress', 'progress', 'Not started', 'PM / coordinator', 250, 34, { note: 'from CPM' }),
  row('In progress', 'progress', 'Waiting for reply', 'Coordinator', 140, 18),
  row('Problematic', 'bad', 'Temp Power', 'CpgPower', 230, 94),
  row('Problematic', 'bad', 'Pending Site Dev.', 'CpgRolloutPM', 190, 77),
  row('Problematic', 'bad', 'Backhaul', 'CpgTransmission', 120, 55),
  row('Problematic', 'bad', 'Permit', 'PM', 80, 120),
  row('Problematic', 'bad', 'Access', 'Contractor', 60, 41),
]
const ICT_ROWS = [
  row('Waiting', 'waiting', 'Waiting for feedback', 'Contractor', 310, 48),
  row('Waiting', 'waiting', 'In validation', 'Coordinator', 90, 9),
  row('Waiting', 'waiting', 'Sent, waiting for ICT', 'ICT', 70, 27, { note: 'imported' }),
  row('Rejected', 'bad', 'Parked', 'PM', 120, 112),
  row('Rejected', 'bad', 'Contractor fix', 'Contractor', 23, 41),
  row('Rejected', 'bad', 'Coverage', 'CpgRolloutPM', 40, 66),
]
const CRA_ROWS = [
  row('Waiting', 'waiting', 'Waiting for feedback', 'Contractor', 210, 31),
  row('Waiting', 'waiting', 'Sent, waiting for CRA', 'CRA', 160, 52),
  row('Rejected', 'bad', 'Contractor fix', 'Contractor', 52, 70),
]

export function staffStatus() {
  return {
    as_of: '2026-12-02', own: false,
    scope: { lens: 'country', key: 'Whole country', label: 'Whole country', chip: '31 provinces' },
    chain: [
      tile('assigned', 'Total assigned', 5233, null, null),
      tile('on_air', 'On air', 4433, 5233, 'assigned'),
      tile('dt_done', 'DT done', 2433, 4433, 'on air'),
      tile('ict_approved', 'approved', 1890, 2433, 'DT done', 'ICT'),
      tile('cra_approved', 'approved', 1560, 2433, 'DT done', 'CRA'),
      tile('both_approved', 'Approved by both', 1200, 2433, 'DT done'),
    ],
    columns: {
      dt: column(DT_ROWS, 'on_air', 'on air', 4433),
      ict: column(ICT_ROWS, 'dt_done', 'DT done', 2433),
      cra: column(CRA_ROWS, 'dt_done', 'DT done', 2433),
    },
  }
}

export function contractorStatus() {
  const dt = PROVINCES.map((name, i) => row('Waiting for your drive test', 'progress', name, 'Contractor',
    60 - i * 4, 24 - i, { over_sla: i < 3 ? 10 - i * 3 : 0 }))
  dt.push(row('Handed in', 'waiting', 'Handed in, waiting for review', 'PM / coordinator', 70, 3))
  const own = (rows, scale) => rows.map((r) => ({ ...r, villages: Math.max(1, Math.round(r.villages * scale)),
    sites: Math.max(1, Math.round(r.sites * scale)), owner: r.owner === 'Contractor' ? 'Contractor' : r.owner }))
  const base = staffStatus()
  return {
    ...base, own: true,
    chain: [
      tile('assigned', 'Assigned to you', 1000, null, null),
      tile('dt_done', 'DT done', 600, 1000, 'assigned'),
      tile('ict_approved', 'approved', 300, 600, 'DT done', 'ICT'),
      tile('cra_approved', 'approved', 200, 600, 'DT done', 'CRA'),
      tile('both_approved', 'Approved by both', 150, 600, 'DT done'),
    ],
    columns: {
      dt: column(dt, 'assigned', 'assigned', 1000),
      ict: column(own(ICT_ROWS, 0.3), 'dt_done', 'DT done', 600),
      cra: column(own(CRA_ROWS, 0.3), 'dt_done', 'DT done', 600),
    },
  }
}

export const rpStatus = (url, view) => (view === 'contractor' ? contractorStatus() : staffStatus())

export function rpStatusDrill(url) {
  const query = new URL(url).searchParams
  const unit = query.get('unit') ?? 'villages'
  const items = Array.from({ length: 60 }, (_, i) => ({
    site_id: `SB${1000 + Math.floor(i / 2)}`, village_id: `${100100 + i}`, village_name: `روستای ${i + 1}`,
    province: PROVINCES[i % PROVINCES.length], contractor: 'پیشرو فن', state: 'With contractor', days: 63 - (i % 40),
  }))
  const groups = query.get('group_by')
    ? [{ name: 'Sara Karimi', villages: 40, sites: 20 }, { name: 'Amir Nobakht', villages: 20, sites: 10 }]
    : undefined
  return { unit, total: 60, villages: 60, sites: 30, items, ...(groups ? { groups } : {}) }
}

export const coordinatorLenses = {
  selectable: false, lens: 'rm', key: 'Nobakht', options: { rm: ['Nobakht'] },
  contractors: ['پیشرو فن', 'ارتباط گستر', 'پارس تل'],
}
