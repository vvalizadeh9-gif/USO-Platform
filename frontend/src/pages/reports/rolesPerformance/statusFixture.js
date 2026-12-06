// A Status payload shaped as GET /kpi/status returns it, for the tests.
const row = (group, tone, reason, owner, villages, sites, oldest_days, extra = {}) => ({
  group, tone, reason, owner, owner_role: owner, villages, sites, oldest_days, over_sla: 0, note: null, ...extra,
})

const tile = (key, label, villages, sites, base, base_label, pct, authority = null) => ({
  key, label, authority, villages, sites, base, base_label, pct,
})

const dtRows = [
  row('In progress', 'progress', 'With contractor', 'Contractor', 820, 400, 63),
  row('In progress', 'progress', 'Health check', 'Contractor', 640, 310, 12),
  row('In progress', 'progress', 'Not started', 'PM / coordinator', 250, 120, 34, { note: 'from CPM' }),
  row('Problematic', 'bad', 'Temp Power', 'CpgPower', 230, 112, 94),
  row('Problematic', 'bad', 'Pending Site Dev.', 'CpgRolloutPM', 190, 95, 77),
]

export const staffStatus = {
  as_of: '2026-12-02',
  own: false,
  scope: { lens: 'country', key: 'Whole country', label: 'Whole country', chip: '31 provinces' },
  chain: [
    tile('assigned', 'Total assigned', 5233, 2400, null, null, null),
    tile('on_air', 'On air', 4433, 2000, 'assigned', 'assigned', 84.7),
    tile('dt_done', 'DT done', 2433, 1000, 'on_air', 'on air', 54.9),
    tile('ict_approved', 'approved', 1890, 700, 'dt_done', 'DT done', 77.7, 'ICT'),
    tile('cra_approved', 'approved', 1560, 600, 'dt_done', 'DT done', 64.1, 'CRA'),
    tile('both_approved', 'Approved by both', 1200, 500, 'dt_done', 'DT done', 49.3),
  ],
  columns: {
    dt: {
      pending: { villages: 1930, sites: 937 },
      base: { key: 'on_air', label: 'on air', villages: 4433, sites: 2000 },
      share: 43.5,
      groups: [{ group: 'In progress', villages: 1710 }, { group: 'Problematic', villages: 420 }],
      rows: dtRows,
      owners: [
        { owner: 'Contractor', owner_role: 'Contractor', villages: 1460, sites: 710, oldest_days: 63,
          over_sla: 0, reasons: ['With contractor', 'Health check'], tones: { progress: 1460 } },
        { owner: 'CpgPower', owner_role: 'CpgPower', villages: 230, sites: 112, oldest_days: 94,
          over_sla: 0, reasons: ['Temp Power'], tones: { bad: 230 } },
        { owner: 'PM / coordinator', owner_role: 'PM', villages: 250, sites: 120, oldest_days: 34,
          over_sla: 0, reasons: ['Not started'], tones: { progress: 250 } },
      ],
    },
    ict: {
      pending: { villages: 543, sites: 300 },
      base: { key: 'dt_done', label: 'DT done', villages: 2433, sites: 1000 },
      share: 22.3,
      groups: [{ group: 'Waiting', villages: 400 }, { group: 'Rejected', villages: 143 }],
      rows: [
        row('Waiting', 'waiting', 'Waiting for feedback', 'Contractor', 310, 262, 48),
        row('Waiting', 'waiting', 'In validation', 'Coordinator', 90, 75, 9),
        row('Rejected', 'bad', 'Parked', 'PM', 120, 90, 112),
        row('Rejected', 'bad', 'Contractor fix', 'Contractor', 23, 20, 41),
      ],
      owners: [
        { owner: 'Contractor', owner_role: 'Contractor', villages: 333, sites: 282, oldest_days: 48,
          over_sla: 0, reasons: ['Waiting for feedback', 'Contractor fix'], tones: { waiting: 310, bad: 23 } },
        { owner: 'PM', owner_role: 'PM', villages: 120, sites: 90, oldest_days: 112, over_sla: 0,
          reasons: ['Parked'], tones: { bad: 120 } },
      ],
    },
    cra: {
      pending: { villages: 0, sites: 0 },
      base: { key: 'dt_done', label: 'DT done', villages: 2433, sites: 1000 },
      share: 0,
      groups: [],
      rows: [],
      owners: [],
    },
  },
}

/** The same payload as a contractor receives it. */
export const contractorStatus = {
  ...staffStatus,
  own: true,
  chain: [
    tile('assigned', 'Assigned to you', 1000, 400, null, null, null),
    tile('dt_done', 'DT done', 600, 250, 'assigned', 'assigned', 60),
    tile('ict_approved', 'approved', 300, 120, 'dt_done', 'DT done', 50, 'ICT'),
    tile('cra_approved', 'approved', 200, 80, 'dt_done', 'DT done', 33.3, 'CRA'),
    tile('both_approved', 'Approved by both', 150, 60, 'dt_done', 'DT done', 25),
  ],
  columns: {
    ...staffStatus.columns,
    dt: {
      pending: { villages: 400, sites: 150 },
      base: { key: 'assigned', label: 'assigned', villages: 1000, sites: 400 },
      share: 40,
      groups: [{ group: 'Waiting for your drive test', villages: 300 }, { group: 'Handed in', villages: 100 }],
      rows: [
        row('Waiting for your drive test', 'progress', 'Qazvin', 'Contractor', 200, 80, 20, { over_sla: 12 }),
        row('Waiting for your drive test', 'progress', 'Tehran', 'Contractor', 100, 40, 5),
        row('Handed in', 'waiting', 'Handed in, waiting for review', 'PM / coordinator', 100, 30, 3),
      ],
      owners: [
        { owner: 'Contractor', owner_role: 'Contractor', villages: 300, sites: 120, oldest_days: 20,
          over_sla: 12, reasons: ['Qazvin', 'Tehran'], tones: { progress: 300 } },
        { owner: 'PM / coordinator', owner_role: 'PM', villages: 100, sites: 30, oldest_days: 3,
          over_sla: 0, reasons: ['Handed in, waiting for review'], tones: { waiting: 100 } },
      ],
    },
  },
}

export const drillPayload = (params) => params.column === 'cra' ? {
  unit: params.unit ?? 'villages', total: 0, villages: 0, sites: 0, items: [],
  ...(params.group_by ? { groups: [] } : {}),
} : ({
  unit: params.unit ?? 'villages',
  total: 2,
  villages: 2,
  sites: 1,
  ...(params.group_by ? { groups: [{ name: 'Alpha', villages: 1, sites: 1 }, { name: 'Beta', villages: 1, sites: 1 }] } : {}),
  items: [
    { site_id: 'S-100', village_id: 'V-1', village_name: 'روستا یک', province: 'قزوین', contractor: 'Alpha', state: 'With contractor', days: 63 },
    { site_id: 'S-100', village_id: 'V-2', village_name: 'روستا دو', province: 'قزوین', contractor: 'Alpha', state: 'With contractor', days: 63 },
  ],
})
