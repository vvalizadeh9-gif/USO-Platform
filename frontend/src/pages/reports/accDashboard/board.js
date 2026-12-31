// What the cards of the Acceptance dashboard show (UEP-123), worked out from
// GET /acceptance/dashboard, in villages. No React here. model.js has the
// months, the selections and the details panel, which the phone shares.
import { stepScale } from '../../../components/insights-kit/chartMath'
import { fmtCount, unitWord } from '../../../components/insights-kit/format'
import { provinceName } from '../../../lib/provinceNames'
import { AGE_NAMES, STATE_NAMES, streamOf, totalsOf } from './model'

const UNIT = 'villages'
const total = (list) => list.reduce((sum, n) => sum + n, 0)
const upper = (stream) => stream.toUpperCase()
/** A part of what is left, always as of today. */
const left = (root, stream, name, base = []) => ({ root, stream, base, today: true, name })

// ---- totals --------------------------------------------------------------

/** What each part of what is left asks for, and its colour on the whole page. */
const PARTS = { rejected: { tone: 'pr', next: 'must be fixed' }, waiting: { tone: 'og', next: 'to follow up' } }
const BLANK = '\u00a0'
const shareOf = ({ count, percent }) => (percent === 0 && count.villages > 0 ? '<1' : percent)

/**
 * The totals, in villages. Every percentage is of what is drive-tested, and
 * together they make 100. In a past year what is left is cut as of today, so
 * its parts are no share of it and no sum.
 */
export function tilesOf(data, stream) {
  const { past, tested, accepted, remaining, parts } = totalsOf(data, stream)
  const tile = ({ key, name, count }, share, caption, rest) => ({
    key, name, sites: count.villages, unit: unitWord(count.villages, UNIT), villages: caption, share, of: '',
    label: `${name}: ${fmtCount(count.villages)} ${unitWord(count.villages, UNIT)}${share == null ? '' : `, ${share}% of drive-tested`}. Show details`, ...rest,
  })
  const [rejected, waiting] = ['rejected', 'waiting'].map((key) => parts.find((part) => part.key === key))
  return {
    lead: [
      tile(tested, null, BLANK, { tone: 'air' }),
      tile(accepted, shareOf(accepted), 'of drive-tested', { tone: 'done' }),
    ],
    pending: [
      tile(remaining, shareOf(remaining), 'of drive-tested'),
      ...[rejected, waiting].map((part, i) => tile({ ...part, name: STATE_NAMES[part.state] }, past ? null : shareOf(part), PARTS[part.key].next,
        { tone: PARTS[part.key].tone, now: past, sign: past ? '' : i ? '+' : '=' })),
    ],
    bars: {
      lead: [{ tone: 'done', n: accepted.count.villages }, { tone: 'air', n: remaining.count.villages }],
      pending: past ? null : [rejected, waiting].map((part) => ({ tone: PARTS[part.key].tone, n: part.count.villages })),
    },
  }
}

// ---- the month -----------------------------------------------------------

/** The month as a sum: Open + DT − Accepted = Close. All years have no start. */
export function statusOf(month, stream) {
  const top = month.start + month.tested
  const steps = [
    ...(month.all ? [] : [{ key: 'open', name: 'Open', n: month.start, tone: 'wait', from: 0, to: month.start }]),
    { key: 'tested', name: 'DT', sign: month.all ? '' : '+', n: month.tested, tone: 'air', from: month.start, to: top },
    { key: 'accepted', name: stream === 'village' ? 'Accepted' : 'Approved', sign: '−', n: month.done, tone: 'done', from: top - month.done, to: top },
    { key: 'close', name: month.all ? 'Remaining now' : 'Close', sign: '=', n: month.end, tone: 'wait', from: 0, to: month.end },
  ]
  const { y } = stepScale(steps)
  return steps.map((step) => ({ ...step, bottom: y(step.from), height: y(step.to) - y(step.from) }))
}

/** Before this day of the month its pace says nothing yet. */
const PACE_FROM = 5

/** The month against its plan in words, and where the open month ends when it
 * goes on like this. `place`: "province" or "CRA region" when the page shows
 * one, which has no plan. */
export function wordsOf(month, { day, days_in_month: days }, stream, place) {
  const { plan, goal, gap, done, open, future, all } = month
  const word = stream === 'village' ? 'accepted' : 'approved'
  if (future) return { line: plan ? `${fmtCount(plan)} planned` : 'Not started yet' }
  if (goal == null) return { line: `${fmtCount(done)} ${word}${place && !all ? `. No plan for one ${place}` : ''}` }
  return {
    late: gap < 0,
    verdict: gap < 0 ? `${fmtCount(-gap)} behind` : 'Plan reached',
    line: `${fmtCount(done)} of ${fmtCount(goal)} planned${open ? ' by today' : ''}`,
    aside: open && day >= PACE_FROM ? `At this pace ${fmtCount((done / day) * days)} of ${fmtCount(plan)}` : '',
  }
}

// ---- what waits, and how long --------------------------------------------

/** The waiting time in three steps, the longer the darker, and what has no date.
 * An authority takes months, so the steps are longer than those of a drive test. */
const STEPS = [
  { key: 'm1', name: 'Up to 1 month', bands: ['le_2w', 'w2_4'] },
  { key: 'm2', name: '1 to 3 months', bands: ['m1_2', 'm2_3'] },
  { key: 'm3', name: 'Over 3 months', bands: ['m3_6', 'gt_6m'] },
  { key: 'none', name: 'No date', bands: ['no_date'] },
]
/** More lines than this: the five largest, and the rest as "Others". */
const MAX_ROWS = 6
/** A part this wide in the narrowest chart, in pixels, has room for its number. */
const CHART = 600
const DIGIT = 8
const fits = (share, text) => (share / 100) * CHART > text.length * DIGIT + 4

/** The villages of one line by band: `keys` are the line's in the server's ages. */
const bandsOf = (ages, keys) => Object.fromEntries(ages.map((age) => [age.key, total(keys.map((key) => age.counts[key]?.villages ?? 0))]))
const inSteps = (by, step) => total(step.bands.map((band) => by[band] ?? 0))

/** Lines as bars on one scale, each cut by its waiting time. */
function barsOf(lines) {
  const steps = STEPS.filter((step) => step.key !== 'none' || lines.some((line) => inSteps(line.by, step) > 0))
  const longest = Math.max(1, ...lines.map((line) => line.n))
  return {
    steps: steps.map(({ key, name }) => ({ key, name })),
    old: total(lines.map((line) => inSteps(line.by, STEPS[2]))),
    rows: lines.map(({ by, ...line }) => {
      const parts = steps.map((step) => ({ key: step.key, name: step.name, n: inSteps(by, step) })).filter((part) => part.n > 0)
      const title = line.title ?? line.name
      return {
        ...line, width: (line.n / longest) * 100,
        parts: parts.map((part) => ({ ...part, text: fits((part.n / longest) * 100, fmtCount(part.n)) ? fmtCount(part.n) : '' })),
        label: `${title}: ${fmtCount(line.n)} ${unitWord(line.n, UNIT)}. ${parts.map((part) => `${part.name} ${fmtCount(part.n)}`).join(', ')}. Show details`,
        tip: { title, under: true, rows: Object.entries(by).filter(([, n]) => n > 0).map(([band, n]) => ({ label: AGE_NAMES[band], value: fmtCount(n) })) },
      }
    }),
  }
}

/** Both authorities: what each one still has to approve, rejected first. A
 * village can miss both approvals, so the lines are more than the villages. */
export function missingTable(data) {
  const lines = ['ict', 'cra'].flatMap((stream) => {
    const totals = data.totals.streams[stream]
    const { ages } = data.remaining[stream]
    const line = (key, root, n, first) => ({
      key: `${stream}-${key}`, tone: PARTS[root].tone, first, n, by: bandsOf(ages, [key]), status: STATE_NAMES[key],
      from: first ? upper(stream) : `${fmtCount(totals.waiting.villages + totals.rejected.villages)} left`,
      title: `${upper(stream)}, ${STATE_NAMES[key].toLowerCase()}`, open: left(root, stream, `${upper(stream)}, ${STATE_NAMES[key].toLowerCase()}`),
    })
    return [line('rj', 'rejected', totals.rejected.villages, true), line('wt', 'waiting', totals.waiting.villages, false)]
  })
  const { waiting, rejected } = data.totals.streams.village
  return { ...barsOf(lines), approvals: total(lines.map((line) => line.n)), villages: waiting.villages + rejected.villages }
}

/** Who or where the answers of one authority are, by the server's word for it. */
const HEADS = { contractor: 'Contractor', province: 'Province', region: 'CRA region' }

/** One authority: why it rejected (`tab` "rejected"), or who has to follow up its
 * open answers ("waiting"). The largest first, at most six lines. */
export function authorityTable(data, stream, tab) {
  const { ages, waiting_by: by } = data.remaining[stream]
  const name = STATE_NAMES[tab === 'rejected' ? 'rj' : 'wt']
  const found = tab === 'rejected'
    ? (data.remaining.village.by_authority?.[stream] ?? []).filter((row) => row.group === 'rj' && row.level === 'sub')
      .map((row) => ({ key: row.key, name: row.label, n: row.villages, ages: [row.key], open: left('rejected', stream, row.label, [row.key]) }))
    : (by?.rows ?? []).map((row) => {
      const label = by.key === 'province' ? provinceName(row.label) : row.label
      return { key: row.key, name: label, n: row.villages, ages: [`wt:${row.key}`], open: left('waiting', stream, `${name}, ${label}`, [`${by.key}:${row.key}`]) }
    })
  const all = found.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  const more = all.length > MAX_ROWS ? all.slice(MAX_ROWS - 1) : []
  const lines = more.length ? [...all.slice(0, MAX_ROWS - 1), {
    key: 'others', name: 'Others', n: total(more.map((line) => line.n)), ages: more.flatMap((line) => line.ages), open: left(tab, stream, name),
  }] : all
  return {
    ...barsOf(lines.map(({ ages: keys, ...line }) => ({ ...line, by: bandsOf(ages, keys) }))),
    name, head: tab === 'rejected' ? 'Reason' : HEADS[by?.key] ?? HEADS.contractor, total: data.totals.streams[stream][tab].villages,
    none: tab === 'rejected' ? 'Nothing is rejected' : `Every village has an answer from ${streamOf(stream).label}`,
  }
}
