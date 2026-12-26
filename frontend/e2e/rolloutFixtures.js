// GET /kpi/rollout, for the computer's page and the phone's.
const step = (key, label, villages, sites, base, pct, this_month = null) =>
  ({ key, label, villages, sites, base, pct, this_month })
const place = (name, dt_done, ict, cra) => ({ key: name, name, dt_done, ict, cra })
const rank = (list, from = 1) => list.map(([name, value], i) => ({ rank: from + i, key: name, name, value }))
export const ROLLOUT = {
  generated_at: '2026-12-14T05:10:00+00:00',
  month: { label: 'Azar 1405', day: 23, days: 30 },
  strip: [
    { key: 'on_air', label: 'On air', now: 109, ref: 98, delta: 11, series: [88, 94, 101, 97, 110, 109], sites: 41, plan: null },
    { key: 'dt_done', label: 'Drive-tested', now: 93, ref: 80, delta: 16, series: [60, 66, 74, 80, 88, 93], sites: 34, plan: { month: 40, due: 30, unit: 'sites' } },
    { key: 'ict_approved', label: 'ICT approved', now: 60, ref: 71, delta: -15, series: [null, null, 72, 70, 66, 60], sites: 24, plan: { month: 90, due: 69, unit: 'villages' } },
    { key: 'cra_approved', label: 'CRA approved', now: 43, ref: 47, delta: -9, series: [null, null, 51, 48, 46, 43], sites: 17, plan: null },
  ],
  funnel: {
    bottleneck: 'both_approved',
    steps: [
      step('assigned', 'Assigned', 3240, 1180, null, null),
      step('on_air', 'On air', 2226, 820, 'assigned', 68.7, 109),
      step('dt_done', 'Drive-tested', 1572, 590, 'on_air', 70.6, 93),
      step('ict_approved', 'ICT approved', 870, 301, 'dt_done', 55.3, 60),
      step('cra_approved', 'CRA approved', 1130, 402, 'dt_done', 71.9, 43),
      step('both_approved', 'Accepted', 428, 150, 'dt_done', 27.2, 30),
    ],
  },
  provinces: {
    all: [
      place('Ilam', 41, 9, 20), place('Isfahan', 120, 74, 88), place('Qom', 24, 19, 20), place('Semnan', 8, 8, 0),
      place('Sistan & Baluchestan', 210, 96, 130), place('Tehran', 160, 104, 122),
    ],
    regions: [place('Central', 184, 123, 142), place('North West', 41, 9, 20), place('South East', 210, 96, 91)],
    number: {
      max: 120,
      top: rank([['Tehran', 120], ['Razavi Khorasan', 96], ['Isfahan', 88]]),
      bottom: rank([['Ilam', 6], ['South Khorasan', 4], ['Semnan', 2]], 29),
    },
    rate: {
      max: 71,
      top: rank([['Qom', 71], ['Yazd', 64], ['Markazi', 61]]),
      bottom: rank([['Sistan & Baluchestan', 9], ['Kohgiluyeh & Boyer-Ahmad', 7], ['Ilam', 4]], 29),
    },
  },
  subscribed: false,
}
