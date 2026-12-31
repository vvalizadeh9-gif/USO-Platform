// What the cards of the Drive test dashboard show (UEP-122), worked out from
// GET /drive-test/dashboard. No React here. model.js has the months, the
// selections and the details panel, which the phone's report shares.
import { stepScale } from '../../../components/insights-kit/chartMath'
import { amount, fmtCount, fmtSigned, unitWord } from '../../../components/insights-kit/format'
import { OTHERS, cameName } from './model'

const PARTS = [
  { key: 'og', count: 'ongoing', name: 'Ongoing', tone: 'mid', icon: 'dt-assign' },
  { key: 'pr', count: 'problematic', name: 'Problematic', tone: 'ink', icon: 'problematic' },
  { key: 'ns', count: 'not_started', name: 'Not started', tone: 'low', icon: 'next-month' },
]

const percent = (n, whole) => (whole ? Math.round((n / whole) * 100) : null)

/** `whole` cut in the proportion of `counts`, in whole numbers that add up to it. */
function cut(whole, counts) {
  const all = counts.reduce((sum, n) => sum + n, 0) || 1
  let run = 0
  let given = 0
  return counts.map((n) => {
    run += n
    const share = Math.round((run / all) * whole) - given
    given += share
    return share
  })
}

/**
 * The totals: on air and drive-tested, then pending and its parts, each in
 * sites, villages and a percentage. Drive-tested is a share of what is on air;
 * pending and its parts are measured against what is drive-tested (Vahid's
 * rule), and the parts add up to pending. In a past year the parts are of
 * today, so they are no share of it.
 */
export function tilesOf(data) {
  const { totals, status_today_only: past } = data
  const came = cameName(data)
  const tile = (key, name, count, share, of, rest) => ({
    key, name, sites: count.sites, unit: unitWord(count.sites, 'sites'), villages: amount(count, 'villages'), share, of,
    label: `${name}${rest.now ? ' now' : ''}: ${amount(count, 'sites')}, ${amount(count, 'villages')}${share == null ? '' : `, ${share}% ${of}`}. Show details`, ...rest,
  })
  const tested = totals.dt_done.sites
  const pending = percent(totals.pending.sites, tested)
  const shares = past || pending == null ? [] : cut(pending, PARTS.map(({ count }) => totals[count].sites))
  return {
    lead: [
      tile('onair', came, totals.on_air, totals.on_air.sites ? 100 : null, '', { tone: 'air', icon: data.counted_from === 'assignment' ? 'my-basket' : 'site' }),
      tile('dtdone', 'Drive-tested', totals.dt_done, percent(tested, totals.on_air.sites), data.counted_from === 'assignment' ? 'of assigned' : 'of on air', { tone: 'done', icon: 'drive-test' }),
    ],
    pending: [
      tile('pending', 'Pending', totals.pending, pending, 'of tested', { icon: 'sla' }),
      ...PARTS.map(({ key, count, name, tone, icon }, i) => tile(key, name, totals[count], shares[i] ?? null, 'of tested', { tone, icon, now: past })),
    ],
    bars: {
      lead: [{ tone: 'done', n: tested }, { tone: 'air', n: Math.max(0, totals.on_air.sites - tested) }],
      pending: past ? null : PARTS.map(({ count, tone }) => ({ tone, n: totals[count].sites })),
    },
  }
}

// ---- the month -----------------------------------------------------------

/** The month as a sum: Open + On air − DT = Close, each with its block between
 * two levels. A contractor counts its basket, and what moved to another one is
 * a step of its own. All years have no start. */
export function statusOf(month, { basket = false } = {}) {
  const { held } = month
  const start = month.all ? 0 : basket ? held.start : month.start
  const came = basket && !month.all ? held.new : month.onAir
  const tested = basket && !month.all ? held.tested : month.done
  const moved = basket && !month.all ? held.moved : 0
  const end = basket && !month.all ? held.end : month.end
  const top = start + came
  const closing = month.all ? 'Pending now' : month.open ? 'Close, so far' : 'Close'
  const steps = [
    ...(month.all ? [] : [{ key: 'open', name: 'Open', n: start, tone: 'mid', from: 0, to: start }]),
    { key: 'came', name: month.all ? month.came : basket ? 'New' : 'On air', sign: month.all ? '' : '+', n: came, tone: 'air', from: start, to: top },
    { key: 'tested', name: 'DT', sign: '−', n: tested, tone: 'done', from: top - tested, to: top },
    ...(moved ? [{ key: 'moved', name: 'Moved', sign: '−', n: moved, tone: 'low', from: top - tested - moved, to: top - tested }] : []),
    { key: 'close', name: closing, sign: '=', n: end, tone: 'ink', from: 0, to: end },
  ]
  const { y } = stepScale(steps)
  return steps.map((step) => ({ ...step, bottom: y(step.from), height: y(step.to) - y(step.from) }))
}

/** The month against its plan: how far it is, and where it should be by now. */
export function planOf({ plan, goal, gap, done, open }) {
  if (plan == null || goal == null) return null
  const full = Math.max(plan, done, 1)
  const n = fmtCount(Math.abs(gap))
  return {
    done: (done / full) * 100, goal: (goal / full) * 100, late: gap < 0,
    words: gap < 0 ? `${n} behind plan` : gap > 0 ? `${n} over plan` : 'On plan',
    due: open ? `Plan by today ${fmtCount(goal)}` : 'Closed month', whole: `Plan of the month ${fmtCount(plan)}`,
  }
}

/** How the gap moved over the shown time: "Grew by 93 this year". */
export function gapWords(months, year) {
  const shown = months.filter((m) => !m.future)
  if (!shown.length) return null
  const by = shown.at(-1).end - (year == null ? 0 : shown[0].start)
  if (year == null) return null
  return { by: fmtCount(Math.abs(by)), way: by > 0 ? 'Grew by' : by < 0 ? 'Fell by' : 'No change', when: shown.at(-1).open ? 'this year' : `in ${year}`, none: !by }
}

/** The months whose gap is written in the chart: the first, the chosen and the
 * last, unless one stands right beside the chosen. */
export function namedGaps(count, focus) {
  return [0, count - 1].filter((i) => i >= 0 && (focus < 0 || i === focus || Math.abs(i - focus) > 1)).concat(focus >= 0 && focus < count ? [focus] : [])
}

/** The tooltip's marks in this page's colours. */
const MARK = { tested: 'dt-air', basket: 'dt-air', accepted: 'dt-done', 'tested-line': 'dt-air', gap: 'dt-gap' }
export const inPageColours = (facts) => facts.map((fact) => (MARK[fact.mark] ? { ...fact, mark: MARK[fact.mark] } : fact))
export const toPlan = fmtSigned

// ---- why problematic -----------------------------------------------------

const BANDS = { lte_1w: 'Up to 1 wk', w1_2: '1 to 2 wk', w2_3: '2 to 3 wk', w3_1m: 'Up to 1 mo', m1_2: '1 to 2 mo', gt_2m: 'Over 2 mo', no_date: 'No date' }
const TONES = { m1_2: 'mid', gt_2m: 'ink' }
const OLDEST = 'gt_2m'
/** More reasons than this: the five largest, and the rest as "Others". */
const MAX_ROWS = 6
const n = (count, unit) => count?.[unit] ?? 0

/** Each reason with how many wait for it and how long, largest first. `size` is
 * a circle's diameter as a share of the largest one, so its area is the number. */
export function reasonTable({ pending }, unit) {
  const all = pending.categories
    .map((c) => ({ key: c.name, name: c.name, n: n(c, unit), counts: pending.ages.map((age) => n(age.counts[`pr:${c.name}`], unit)) }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  const add = (lists) => pending.ages.map((_, i) => lists.reduce((sum, counts) => sum + counts[i], 0))
  const rest = all.slice(MAX_ROWS - 1)
  const rows = all.length <= MAX_ROWS ? all
    : [...all.slice(0, MAX_ROWS - 1), { key: OTHERS, name: 'Others', n: rest.reduce((sum, row) => sum + row.n, 0), counts: add(rest.map((row) => row.counts)) }]
  const shown = pending.ages.map((age, i) => ({ key: age.key, i })).filter(({ key, i }) => key !== 'no_date' || rows.some((row) => row.counts[i] > 0))
  const most = Math.max(1, ...rows.flatMap((row) => row.counts))
  const longest = Math.max(1, ...rows.map((row) => row.n))
  const problems = pending.ages.map((age) => n(age.counts.pr, unit))
  return {
    bands: shown.map(({ key }) => ({ key, name: BANDS[key] ?? key })),
    rows: rows.map((row) => ({
      key: row.key, name: row.name, n: row.n, width: (row.n / longest) * 100,
      cells: shown.map(({ key, i }) => ({ key, n: row.counts[i], tone: TONES[key] ?? 'low', size: Math.sqrt(row.counts[i] / most) })),
    })),
    old: problems[pending.ages.findIndex((age) => age.key === OLDEST)] ?? 0,
    total: problems.reduce((sum, one) => sum + one, 0),
  }
}
