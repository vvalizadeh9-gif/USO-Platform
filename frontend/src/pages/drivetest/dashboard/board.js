// What the cards of the Drive test dashboard show (UEP-122), worked out from
// GET /drive-test/dashboard. No React here. model.js has the months, the
// selections and the details panel, which the phone's report shares.
import { stepScale } from '../../../components/insights-kit/chartMath'
import { amount, fmtCount, fmtSigned, unitWord } from '../../../components/insights-kit/format'
import { shamsiDayLabelEn } from '../../../lib/shamsi'
import { OTHERS, cameName, inState, problematic } from './model'

/** One colour, one meaning, on the whole page (dt-board.css). */
const PARTS = [
  { key: 'og', count: 'ongoing', name: 'Ongoing' },
  { key: 'pr', count: 'problematic', name: 'Problematic' },
  { key: 'ns', count: 'not_started', name: 'Not started' },
]

const val = (count, unit) => count?.[unit] ?? 0
const total = (list) => list.reduce((sum, n) => sum + n, 0)
const percent = (n, whole) => (whole ? Math.round((n / whole) * 100) : null)
const minutes = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })

/** "18 Azar, 08:00": when the figures came in, in Tehran. A moment without a
 * zone is UTC. The year only when it is not this one. */
export function dataFrom({ data_from: moment, today }) {
  if (!moment) return ''
  const at = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(moment) ? moment : `${moment}Z`)
  const day = shamsiDayLabelEn(at)
  return day && `${day.replace(` ${today.year}`, '')}, ${minutes.format(at)}`
}

// ---- totals --------------------------------------------------------------

/** `whole` cut in the proportion of `counts`, in whole numbers that add up to it. */
function cut(whole, counts) {
  const all = total(counts) || 1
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
 * today, so they are no share of it and no sum.
 */
export function tilesOf(data) {
  const { totals, status_today_only: past } = data
  const own = data.counted_from === 'assignment'
  const tile = (key, name, count, share, of, rest) => ({
    key, name, sites: count.sites, unit: unitWord(count.sites, 'sites'), villages: amount(count, 'villages'), share, of,
    label: `${name}${rest?.now ? ' now' : ''}: ${amount(count, 'sites')}, ${amount(count, 'villages')}${share == null ? '' : `, ${share}% ${of || 'of tested'}`}. Show details`, ...rest,
  })
  const tested = totals.dt_done.sites
  const pending = percent(totals.pending.sites, tested)
  const shares = past || pending == null ? [] : cut(pending, PARTS.map(({ count }) => totals[count].sites))
  return {
    lead: [
      tile('onair', cameName(data), totals.on_air, null, '', { tone: 'air' }),
      tile('dtdone', 'Drive-tested', totals.dt_done, percent(tested, totals.on_air.sites), own ? 'of assigned' : 'of on air', { tone: 'done' }),
    ],
    pending: [
      tile('pending', 'Pending', totals.pending, pending, 'of tested'),
      ...PARTS.map(({ key, count, name }, i) => tile(key, name, totals[count], shares[i] ?? null, '', { tone: key, now: past, sign: past ? '' : i ? '+' : '=' })),
    ],
    bars: {
      lead: [{ tone: 'done', n: tested }, { tone: 'air', n: Math.max(0, totals.on_air.sites - tested) }],
      pending: past ? null : PARTS.map(({ key, count }) => ({ tone: key, n: totals[count].sites })),
    },
  }
}

// ---- the month -----------------------------------------------------------

/** The month as a sum: Open + On air − DT = Close, each with its block between
 * two levels. A contractor counts its basket, and what moved to another one is
 * a step of its own. All years have no start. */
export function statusOf(month, { basket = false } = {}) {
  const held = basket && !month.all ? month.held : { start: month.all ? 0 : month.start, new: month.onAir, tested: month.done, moved: 0, end: month.end }
  const top = held.start + held.new
  const steps = [
    ...(month.all ? [] : [{ key: 'open', name: 'Open', n: held.start, tone: 'wait', from: 0, to: held.start }]),
    { key: 'came', name: month.all ? month.came : basket ? 'New' : 'On air', sign: month.all ? '' : '+', n: held.new, tone: 'air', from: held.start, to: top },
    { key: 'tested', name: 'DT', sign: '−', n: held.tested, tone: 'done', from: top - held.tested, to: top },
    ...(held.moved ? [{ key: 'moved', name: 'Moved', sign: '−', n: held.moved, tone: 'ns', from: top - held.tested - held.moved, to: top - held.tested }] : []),
    { key: 'close', name: month.all ? 'Pending now' : 'Close', sign: '=', n: held.end, tone: 'wait', from: 0, to: held.end },
  ]
  const { y } = stepScale(steps)
  return steps.map((step) => ({ ...step, bottom: y(step.from), height: y(step.to) - y(step.from) }))
}

/** Before this day of the month its pace says nothing yet. */
const PACE_FROM = 5

/** The month against its plan in words, and where the open month ends when it
 * goes on like this. */
export function wordsOf(month, { day, days_in_month: days }, unit) {
  const { plan, goal, gap, done, open, future, all } = month
  if (future) return { line: plan ? `${fmtCount(plan)} drive tests planned` : 'Not started yet' }
  if (goal == null) return { line: `${fmtCount(done)} drive-tested${unit === 'villages' && !all ? '. The plan is counted in sites' : ''}` }
  return {
    late: gap < 0,
    verdict: gap < 0 ? `${fmtCount(-gap)} behind` : 'Plan reached',
    line: `${fmtCount(done)} of ${fmtCount(goal)} planned${open ? ' by today' : ''}`,
    aside: open && month.month && day >= PACE_FROM ? `At this pace ${fmtCount((done / day) * days)} of ${fmtCount(plan)}` : '',
  }
}

/** How the gap moved over the shown year: "Grew by 93 this year". */
export function gapWords(months, year) {
  const shown = months.filter((m) => !m.future)
  if (!shown.length || year == null) return null
  const by = shown.at(-1).end - shown[0].start
  return { by: by ? fmtCount(Math.abs(by)) : '', way: by > 0 ? 'Grew by' : by < 0 ? 'Fell by' : 'No change', when: shown.at(-1).open ? 'this year' : `in ${year}` }
}

/** The tooltip's marks in this page's colours. */
const MARK = { tested: 'dt-air', basket: 'dt-air', accepted: 'dt-done', 'tested-line': 'dt-air', gap: 'dt-gap' }
export const inPageColours = (facts) => facts.map((fact) => (MARK[fact.mark] ? { ...fact, mark: MARK[fact.mark] } : fact))
export const toPlan = fmtSigned

// ---- what waits, and how long --------------------------------------------

/** The waiting time in three steps, the longer the darker, and what has no date. */
const STEPS = [
  { key: 'm1', name: 'Up to 1 month', bands: ['lte_1w', 'w1_2', 'w2_3', 'w3_1m'] },
  { key: 'm2', name: '1 to 2 months', bands: ['m1_2'] },
  { key: 'm3', name: 'Over 2 months', bands: ['gt_2m'] },
  { key: 'none', name: 'No date', bands: ['no_date'] },
]
const EXACT = { lte_1w: 'Up to 1 week', w1_2: '1 to 2 weeks', w2_3: '2 to 3 weeks', w3_1m: '3 weeks to 1 month', m1_2: '1 to 2 months', gt_2m: 'More than 2 months', no_date: 'No start date' }
/** More lines than this: the five largest, and the rest as "Others". */
const MAX_ROWS = 6
/** A part this wide in the narrowest chart, in pixels, has room for its number. */
const CHART = 600
const DIGIT = 8
const fits = (share, text) => (share / 100) * CHART > text.length * DIGIT + 4

/** What the lines of a tab are: the reasons of the problematic sites, or the
 * contractors that have the ongoing ones. `open` is what a line opens. */
const TABS = {
  pr: {
    name: 'Problematic', head: 'Reason', none: 'No problematic sites',
    lines: (pending) => pending.categories.map((c) => ({ key: c.name, name: c.name, count: c, open: problematic(c.name) })),
    rest: problematic(),
  },
  og: {
    name: 'Ongoing', head: 'Contractor', none: 'No ongoing sites',
    lines: (pending) => (pending.contractors ?? []).map((c) => ({
      key: String(c.id ?? ''), name: c.name, count: c,
      open: { root: 'pending', today: true, filters: [inState('og'), { key: 'contractor', value: String(c.id ?? ''), label: c.name }] },
    })),
    rest: { root: 'pending', today: true, filters: [inState('og')] },
  },
}

/** Each reason or contractor with how many wait for it and how long, the
 * largest first: one bar, cut by the waiting time. */
export function waitingTable({ pending }, unit, tab) {
  const { name, head, none, lines, rest } = TABS[tab]
  const counts = (key) => Object.fromEntries(pending.ages.map((age) => [age.key, val(age.counts[key], unit)]))
  const all = lines(pending)
    .map((line) => ({ ...line, n: val(line.count, unit), by: counts(`${tab}:${line.key}`) }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  const more = all.length > MAX_ROWS ? all.slice(MAX_ROWS - 1) : []
  const rows = more.length ? [...all.slice(0, MAX_ROWS - 1), {
    key: OTHERS, name: 'Others', open: rest, n: total(more.map((line) => line.n)),
    by: Object.fromEntries(pending.ages.map(({ key }) => [key, total(more.map((line) => line.by[key]))])),
  }] : all
  const whole = counts(tab)
  const steps = STEPS.filter(({ key, bands }) => key !== 'none' || whole[bands[0]] > 0)
  const longest = Math.max(1, ...rows.map((row) => row.n))
  return {
    name, head, none, total: val(pending.states[tab], unit), old: whole.gt_2m ?? 0,
    steps: steps.map((step) => ({ key: step.key, name: step.name })),
    rows: rows.map(({ key, name: line, open, n, by }) => {
      const parts = steps.map((step) => ({ key: step.key, name: step.name, n: total(step.bands.map((band) => by[band] ?? 0)) })).filter((part) => part.n > 0)
      return {
        key, name: line, open, n, width: (n / longest) * 100,
        parts: parts.map((part) => ({ ...part, text: fits((part.n / longest) * 100, fmtCount(part.n)) ? fmtCount(part.n) : '' })),
        label: `${line}: ${fmtCount(n)} ${unitWord(n, unit)}. ${parts.map((part) => `${part.name} ${fmtCount(part.n)}`).join(', ')}. Show details`,
        tip: { title: line, under: true, rows: pending.ages.filter((age) => by[age.key] > 0).map((age) => ({ label: EXACT[age.key] ?? age.label, value: fmtCount(by[age.key]) })) },
      }
    }),
  }
}
