// Ranking (UEP-44): the pure rules the board draws by. The server sends every
// count for every step; points, order, zones, Move and the ticker are worked
// out here, so playback, mode switches and points edits need no request.

export const GROUPS = [
  { key: 'contractor', label: 'Contractors', one: 'Contractor' },
  { key: 'coordinator', label: 'Coordinators', one: 'Coordinator' },
  { key: 'regional_manager', label: 'Regional managers', one: 'Regional manager' },
]

export const ITEM_LABELS = {
  dt: 'DT done', ot: 'On time', ict: 'ICT', cra: 'CRA', both: 'Both', rej: 'Rejected',
}
export const MIN_POINTS = -10
export const MAX_POINTS = 20
export const STEP_MS = 1800

export const MODES = [{ key: 'points', label: 'Points' }, { key: 'approvals', label: 'Approvals' }]
export const TECHS = [{ key: 'ict', label: 'ICT' }, { key: 'cra', label: 'CRA' }, { key: 'both', label: 'Both' }]
export const SHOWS = [{ key: 'approved', label: 'Approved' }, { key: 'remaining', label: 'Remaining' }]

const pick = (list, value, fallback) => (list.some((o) => o.key === value) ? value : fallback)

// ----- URL state: mode, period, technology, show and step ------------------

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** What the query string says. Anything unknown falls back to the default. */
export function readState(params) {
  const from = params.get('from')
  const to = params.get('to')
  const custom = ISO.test(from ?? '') && ISO.test(to ?? '') && from <= to
  const step = Number.parseInt(params.get('step'), 10)
  return {
    mode: pick(MODES, params.get('mode'), 'points'),
    tech: pick(TECHS, params.get('tech'), 'both'),
    show: pick(SHOWS, params.get('show'), 'approved'),
    from: custom ? from : null,
    to: custom ? to : null,
    step: Number.isInteger(step) && step >= 0 ? step : null,
  }
}

/** The query for a state: defaults are left out, so a plain view is a plain URL. */
export function writeState(state) {
  const out = new URLSearchParams()
  if (state.mode !== 'points') out.set('mode', state.mode)
  if (state.mode === 'approvals') {
    if (state.tech !== 'both') out.set('tech', state.tech)
    if (state.show !== 'approved') out.set('show', state.show)
  }
  if (state.from && state.to) {
    out.set('from', state.from)
    out.set('to', state.to)
  }
  if (state.step != null) out.set('step', String(state.step))
  return out
}

// ----- Values, order, zones and Move ----------------------------------------

/** Points at a step: the switched-on items, count at the step times points. */
export function pointsAt(person, step, rules) {
  return rules.reduce(
    (sum, r) => (r.enabled ? sum + (person.counts[r.item_key]?.[step] ?? 0) * r.points : sum),
    0,
  )
}

export function valueAt(person, step, ctx) {
  if (ctx.mode === 'points') return pointsAt(person, step, ctx.rules)
  return (ctx.show === 'approved' ? person.approved : person.remaining)[ctx.tech][step] ?? 0
}

/** Remaining counts what is left, so there fewer is first; elsewhere more is. */
export const fewestFirst = (ctx) => ctx.mode === 'approvals' && ctx.show === 'remaining'

/**
 * Ranked, rank 1 first. Ties go to whoever has more fully approved villages,
 * then to the name.
 */
export function rankPeople(people, step, ctx) {
  const sign = fewestFirst(ctx) ? -1 : 1
  const rows = people.map((p) => ({
    person: p, value: valueAt(p, step, ctx), full: p.approved.both[step] ?? 0,
  }))
  rows.sort((a, b) => (
    sign * (b.value - a.value) || b.full - a.full || a.person.name.localeCompare(b.person.name)
  ))
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
}

/** The top and the bottom fifth (rounded, at least one each). */
export function zoneOf(rank, count) {
  const size = Math.max(1, Math.round(count * 0.2))
  if (rank <= size) return 'top'
  return rank > count - size ? 'bottom' : 'mid'
}

/** The change in rank since the previous frame: > 0 climbed, < 0 slipped. */
export const moveOf = (previousRank, rank) => (previousRank == null ? 0 : previousRank - rank)

export function moveText(move) {
  if (move > 0) return `▲ ${move}`
  return move < 0 ? `▼ ${Math.abs(move)}` : '–'
}

export const moveTone = (move) => (move > 0 ? 'up' : move < 0 ? 'down' : 'flat')

/** One frame: every group ranked at a step, with Move against `previous`. */
export function buildBoard(data, step, ctx, previous = null) {
  return GROUPS.map((group) => {
    const ranked = rankPeople(data.groups[group.key], step, ctx)
    const before = previous?.find((g) => g.key === group.key)
    const rows = ranked.map((r) => {
      const was = before?.rows.find((x) => x.id === r.person.id)?.rank
      return {
        id: r.person.id, name: r.person.name, initial: r.person.initial, value: r.value, rank: r.rank,
        zone: zoneOf(r.rank, ranked.length), move: moveOf(was, r.rank), full: r.full,
      }
    })
    const total = rows.reduce((sum, r) => sum + r.value, 0)
    return { ...group, rows, total, leader: rows[0] ?? null }
  })
}

// ----- Words ----------------------------------------------------------------

export function totalText(total, ctx) {
  const n = total.toLocaleString('en-US')
  if (ctx.mode === 'points') return `Total ${n} pts`
  const tech = TECHS.find((t) => t.key === ctx.tech).label
  return `${ctx.show === 'approved' ? 'Approved' : 'Remaining'} ${tech} · ${n} villages`
}

export const valueHead = (ctx) => (ctx.mode === 'points' ? 'Points' : 'Villages')

function measureText(ctx) {
  if (ctx.mode === 'points') return 'points'
  const tech = TECHS.find((t) => t.key === ctx.tech).label
  return `${ctx.show === 'approved' ? 'approved' : 'remaining'} ${tech}`
}

/** The "Latest moves" ticker: this frame's rank changes, then one leader line per group. */
export function tickerEvents(board, ctx) {
  const moves = board.flatMap((group) => group.rows
    .filter((r) => r.move !== 0)
    .map((r) => ({
      key: `${group.key}:${r.id}`, tone: r.move > 0 ? 'up' : 'down', glyph: r.move > 0 ? '▲' : '▼',
      text: `${r.name} ${r.move > 0 ? 'climbs to' : 'slips to'} #${r.rank}`,
    })))
  const leaders = board.filter((g) => g.leader).map((g) => ({
    key: `lead:${g.key}`, tone: 'lead', glyph: '●',
    text: `${g.leader.name} leads ${g.label.toLowerCase()} on ${measureText(ctx)}`,
  }))
  return [...moves, ...leaders]
}

/** The one polite announcement when a step finishes: who leads, per group that changed. */
export function leaderAnnouncement(board, previous) {
  if (!previous) return ''
  return board
    .filter((g) => g.leader && previous.find((p) => p.key === g.key)?.leader?.id !== g.leader.id)
    .map((g) => `${g.leader.name} now leads ${g.label.toLowerCase()}.`)
    .join(' ')
}

/** The row's one spoken sentence: "Rank 2, Contractor B, 1,302 points, up 1". */
export function rowLabel(row, ctx) {
  const unit = ctx.mode === 'points' ? 'points' : 'villages'
  const move = row.move > 0 ? `up ${row.move}` : row.move < 0 ? `down ${Math.abs(row.move)}` : 'no change'
  return `Rank ${row.rank}, ${row.name}, ${row.value.toLocaleString('en-US')} ${unit}, ${move}`
}

// ----- Flip tiles -------------------------------------------------------------

/** The widest value, in characters: every row of a view gets this many tiles. */
export function tileWidth(values, floor = 2) {
  return values.reduce((w, v) => Math.max(w, String(v).length), floor)
}

/**
 * A value as right-aligned tiles, blank on the left. A tile flips only when
 * its character differs from the previous frame's tile in the same place.
 */
export function flipTiles(value, previous, width) {
  const now = String(value).padStart(width)
  const before = previous == null ? now : String(previous).padStart(width)
  return [...now].map((char, i) => ({ char: char === ' ' ? '' : char, flip: char !== before[i] }))
}

// ----- Time -------------------------------------------------------------------

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const YEAR = new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone: 'UTC' })
const utc = (iso) => new Date(`${iso}T00:00:00Z`)

/** "8 Oct – 6 Dec 2026"; the year on both ends when it differs. */
export function rangeText(start, end) {
  const a = utc(start)
  const b = utc(end)
  const sameYear = YEAR.format(a) === YEAR.format(b)
  const left = sameYear ? DAY.format(a) : `${DAY.format(a)} ${YEAR.format(a)}`
  return `${left} – ${DAY.format(b)} ${YEAR.format(b)}`
}

export const stepTitle = (step) => rangeText(step.start, step.end)

/** Monthly steps are Shamsi names with Persian digits: they are set in Vazirmatn. */
export const isPersianLabel = (label) => /[؀-ۿ]/.test(label)

/** The drill panel's query for one row at one step. */
export function drillQuery({ group, person, step, ctx, from, to }) {
  const query = { group, person, step, mode: ctx.mode }
  if (ctx.mode === 'approvals') Object.assign(query, { tech: ctx.tech, show: ctx.show })
  if (from && to) Object.assign(query, { from, to })
  return query
}
