// Status: the rules the tab draws by, kept out of the components so they can be
// tested on their own. Every number comes from the server
// (app/services/performance/status.py); nothing here counts a village.
import { roleLabel } from '../../../lib/roles'
import { formatNumber } from '../../../lib/numbers'

export const MODES = [
  { key: 'reason', label: 'By reason' },
  { key: 'owner', label: 'By owner' },
]

export const DEFAULT_MODE = 'reason'

/**
 * The three boxes, in order. `title` names the region for assistive tech;
 * `short` is the box heading, `headline` the label of its totals row, `pill`
 * what its status pill says while something is pending.
 */
export const COLUMNS = [
  {
    key: 'dt', title: 'Drive test · not done', ownTitle: 'Drive test · waiting for you', edge: 'dt',
    short: 'Drive test', headline: 'Not done', ownHeadline: 'Waiting for you',
    pill: 'In progress', icon: 'car', authority: 'DT',
  },
  {
    key: 'ict', title: 'ICT · not approved', edge: 'ict',
    short: 'ICT', headline: 'Not approved', pill: 'In review', icon: 'certificate--check', authority: 'ICT',
  },
  {
    key: 'cra', title: 'CRA · not approved', edge: 'cra',
    short: 'CRA', headline: 'Not approved', pill: 'In review', icon: 'task--approved', authority: 'CRA',
  },
]

export const headlineOf = (column, own) => (own && column.ownHeadline) || column.headline

/** Bar and text colour classes: grey in progress, amber waiting, red bad. */
export const TONES = ['progress', 'waiting', 'bad']

export function modeOf(value) {
  return MODES.some((m) => m.key === value) ? value : DEFAULT_MODE
}

/** A count, or "–" for zero: an empty cell is not a number to read. */
export function fmtN(value) {
  return value ? formatNumber(value) : '–'
}

export function fmtPct(value) {
  return value == null ? '–' : `${Math.round(value)}%`
}

/** "As of Wed, 2 Dec 2026" -- English, Gregorian; the server sends the
 * Tehran day, so it is read as that day whatever the browser's zone. */
export function asOfText(iso) {
  if (!iso) return ''
  const day = new Date(`${iso}T12:00:00Z`)
  const part = (options) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(day)
  return `As of ${part({ weekday: 'short' })}, ${part({ day: 'numeric' })} ${part({ month: 'short' })} ${part({ year: 'numeric' })}`
}

/** A contractor's own work reads "You"; a team role reads by its label. */
export function ownerLabel(owner, own) {
  if (own && owner === 'Contractor') return 'You'
  return roleLabel(owner)
}

export function columnTitle(column, own) {
  return own && column.ownTitle ? column.ownTitle : column.title
}

/**
 * What a column lists. By reason: the server's rows, grouped; each row's
 * owner on its second line unless it only repeats the name. By owner: the
 * server's per-owner figures (counted from the villages, so a village in two
 * rows of one owner is one village), the reasons on the second line.
 */
export function shownGroups(column, mode, own) {
  if (mode === 'owner') {
    const rows = column.owners.map((o) => ({
      key: `owner|${o.owner}`,
      group: 'By owner',
      owner: o.owner,
      name: ownerLabel(o.owner, own),
      second: o.reasons.length === 1 && o.reasons[0] === ownerLabel(o.owner, own) ? '' : o.reasons.join(' · '),
      villages: o.villages,
      sites: o.sites,
      oldest_days: o.oldest_days,
      over_sla: o.over_sla,
      segs: TONES.filter((t) => o.tones[t]).map((t) => ({ tone: t, n: o.tones[t] })),
      drill: { owner: o.owner },
    }))
    return [{ title: 'By owner', tone: 'progress', total: null, rows }]
  }
  const groups = column.groups.map((g) => ({
    title: g.group,
    total: g.villages,
    rows: column.rows.filter((r) => r.group === g.group).map((r) => reasonRow(r, own)),
  }))
  return groups.map((g) => ({ ...g, tone: g.rows[0]?.segs[0]?.tone ?? 'progress' }))
}

function reasonRow(r, own) {
  const owner = ownerLabel(r.owner, own)
  const late = r.over_sla ? `${formatNumber(r.over_sla)} over SLA` : ''
  return {
    key: `${r.group}|${r.reason}|${r.owner}`,
    group: r.group,
    owner: r.owner,
    name: r.reason,
    // Contractor province lines say nothing about the owner: it is always you.
    second: late || (owner === r.reason || (own && owner === 'You' && r.group === 'Waiting for your drive test') ? '' : owner),
    late: Boolean(late),
    villages: r.villages,
    sites: r.sites,
    oldest_days: r.oldest_days,
    over_sla: r.over_sla,
    note: r.note,
    persian: r.group === 'Waiting for your drive test',
    segs: [{ tone: r.tone, n: r.villages }],
    drill: { reason: r.reason, owner: r.owner },
  }
}

/** Group totals read "N villages": a site can be in two rows, so never sites. */
export function groupTotal(group) {
  return group.total == null ? null : `${formatNumber(group.total)} villages`
}

/** A row is red when everything in it is problematic or rejected. */
export const isBad = (row) => row.segs.length > 0 && row.segs.every((s) => s.tone === 'bad')

/** The rows of a box in one list: the groups' headings are the rows' colour. */
export function boxRows(column, mode, own) {
  return shownGroups(column, mode, own).flatMap((g) => g.rows)
}

/** "Export ICT · Waiting – 95 villages to Excel". */
export function exportAria(box, item, count, unit = 'villages') {
  const noun = count === 1 ? unit.replace(/s$/, '') : unit
  return `Export ${box} · ${item} – ${formatNumber(count)} ${noun} to Excel`
}

/**
 * The side panel's rows from the server's `groups`: most first, each with its
 * share of the total. Nobody-owns rows say so instead of posing as a person.
 */
export function holderRows(groups, total) {
  return groups.map((g) => {
    const unowned = g.name === 'Unattributed'
    return {
      name: g.name,
      count: g.villages,
      share: total ? (g.villages * 100) / total : null,
      attribution: unowned ? 'unowned' : 'owned',
      note: unowned ? 'No current owner in the province mapping' : undefined,
      sub: `${formatNumber(g.sites)} ${g.sites === 1 ? 'site' : 'sites'}`,
    }
  })
}

export function rowAria(row) {
  const parts = [row.name]
  if (row.second && !row.late) parts.push(row.second)
  return `${parts.join(', ')}: ${row.villages} villages, ${row.sites} sites`
}

export function tileAria(tile) {
  const name = tile.authority ? `${tile.authority} ${tile.label}` : tile.label
  const share = tile.pct == null ? '' : `, ${fmtPct(tile.pct)} of ${tile.base_label}`
  return `${name}: ${tile.villages} villages, ${tile.sites} sites${share}`
}

/** The server's `scope` query for a scope picker value (null: the reader's own). */
export function statusScope(scope) {
  return scope && scope.lens !== 'country' ? `${scope.lens}:${scope.key}` : undefined
}

/** The query the drill panel (and its Excel file) sends: the figure clicked. */
export function drillParams({ column, reason, owner, group_by, group_key }, scope) {
  const params = { column }
  if (reason) params.reason = reason
  if (owner) params.owner = owner
  if (group_by) params.group_by = group_by
  if (group_key) params.group_key = group_key
  if (scope) params.scope = scope
  return params
}
