// ICT and CRA results (UEP-82): what a village's status is called, what the
// person may do with it, and the results of a letter. Plain functions; the
// server decides every state and checks every save again.

export const APPROVED = 'approved'
export const REJECTED = 'rejected'

/** Who is looking: MTN (a PM or a coordinator), a contractor, or a team that owns rejected villages. */
export const MTN = 'mtn'
export const CONTRACTOR = 'contractor'
export const TEAM = 'team'
export const READER = 'reader'

/** @param {Record<string, boolean>} [can] the inbox's abilities */
export function viewerOf(can) {
  if (!can || can.read_only) return READER
  if (can.owner_fix) return TEAM
  return can.lands_directly ? MTN : CONTRACTOR
}

const ORDER = ['not_filled', 'rejected', 'waiting', 'rejected_teams', 'in_validation']
const TONES = { not_filled: 'none', rejected: 'bad', waiting: 'wait', rejected_teams: 'others', in_validation: 'check' }

/** A status in words: MTN reads what the village waits for, a contractor who holds it. */
export function statusName(key, authority, viewer) {
  const isContractor = viewer === CONTRACTOR
  return {
    not_filled: 'No result yet',
    rejected: 'Rejected',
    waiting: `${isContractor ? 'With' : 'Waiting for'} ${authority}`,
    rejected_teams: 'With teams',
    in_validation: isContractor ? 'With MTN' : 'In validation',
  }[key]
}

/** The numbers over the list, for MTN and contractors. */
export function statusParts(buckets, authority, viewer) {
  return ORDER.filter((key) => key !== 'rejected_teams' || viewer === CONTRACTOR).map((key) => ({
    key, tone: TONES[key], count: buckets?.[key] ?? 0,
    // "Waiting" is enough over the list; the rows say for whom.
    name: key === 'waiting' && viewer !== CONTRACTOR ? 'Waiting' : statusName(key, authority, viewer),
  }))
}

/** A team's numbers: its villages all have one status, so these say what is urgent. */
const TEAM_FILTERS = {
  late: { name: 'Late', late: true, test: (row) => row.over_sla },
  quiet: { name: 'No comment', test: (row) => row.stale },
}
export const teamParts = (rows) => Object.entries(TEAM_FILTERS).map(([key, { name, late, test }]) => ({
  key, name, late, count: rows.filter(test).length,
}))

/** Not a number over the list: Home's "Returned" row opens these. */
export const RETURNED = 'returned'

/** @param {object[]} rows @param {string} part  a number's key, 'returned', or '' for all */
export function rowsInPart(rows, part, viewer) {
  if (!part) return rows
  if (part === RETURNED) return rows.filter((row) => row.returned)
  if (viewer === TEAM) return TEAM_FILTERS[part] ? rows.filter(TEAM_FILTERS[part].test) : rows
  return rows.filter((row) => row.status_bucket === part)
}

/** How a sorted column reads a row. */
export const SORT_VALUES = {
  name: (row) => row.village_name || row.village_code || '',
  site: (row) => row.site_code || '',
  contractor: (row) => row.contractor || '',
  status: (row) => ORDER.indexOf(row.status_bucket),
  days: (row) => row.days_in_basket,
}

/** What happened last, under the status. */
function statusNote(row) {
  if (row.returned) return 'Returned'
  if (row.recovered || row.recovery?.status === 'waiting') return 'Recovered'
  if (row.state !== REJECTED) return ''
  return row.recovery?.status === 'returned' ? 'Sent back' : row.category ?? ''
}

/** @returns {{ name: string, tone: string, note: string }} the status cell of a row */
export const statusOf = (row, authority, viewer) => ({
  name: statusName(row.status_bucket, authority, viewer), tone: TONES[row.status_bucket], note: statusNote(row),
})

// ---- What a person can do ----
export const ACT_NAMES = { owner: 'Reason and owner', recover: 'Recover', letter: 'New letter', comment: 'Comment' }

const isRejected = (row) => row.state === REJECTED && !row.in_validation

/** Whether a letter can be filled for the village. */
export const canFill = (row) => !row.in_validation && !row.with_others && openTechs(row).length > 0

/** The things this person can do with the village, the likeliest first. */
export function actsOf(row, viewer) {
  if (viewer === READER) return []
  if (row.in_validation || row.with_others) return ['comment']
  if (!isRejected(row)) return viewer === TEAM ? ['comment'] : ['letter']
  if (viewer === TEAM) return ['recover']
  return viewer === MTN ? ['owner', 'recover', 'letter'] : ['recover', 'letter']
}

/** The way of a rejected village back to the authority. */
export const RECOVERY_STEPS = ['Rejected', 'Recover', 'MTN check', 'New letter']

/** Where on that way the village stands, or -1 when it is not on it. */
export function recoveryStep(row) {
  if (row.recovery?.status === 'waiting') return 2
  if (isRejected(row)) return 1
  return row.recovered ? 3 : -1
}

// ---- Results of a letter ----
/** The technologies a letter can still decide. */
export const openTechs = (row) => (row?.techs ?? []).filter((t) => t.state !== APPROVED).map((t) => t.tech)
export const allApproved = (row) => Object.fromEntries(openTechs(row).map((tech) => [tech, APPROVED]))
export const hasRejection = (picks) => Object.values(picks ?? {}).includes(REJECTED)

/** The village's result: one rejected technology rejects it, all open ones approved approve it.
 * @returns {'none' | 'partial' | 'approved' | 'rejected'} */
export function outcomeOf(picks, open) {
  const set = open.map((tech) => picks[tech]).filter(Boolean)
  if (!set.length) return 'none'
  if (set.includes(REJECTED)) return REJECTED
  return set.length === open.length ? APPROVED : 'partial'
}

/** One technology's result; pressing the same one again clears it. */
export function togglePick(picks, tech, result) {
  const { [tech]: before, ...rest } = picks
  return before === result ? rest : { ...picks, [tech]: result }
}

// ---- Moving through the list ----
/** The row `way` steps from `row`, or null at the ends. */
export const rowBeside = (rows, row, way) => rows[rows.findIndex((r) => r.village_id === row?.village_id) + way] ?? null

/** After a decision: the next row, or the one before when it was the last. */
export const rowAfter = (rows, row) => rowBeside(rows, row, 1) ?? (rows.length > 1 ? rowBeside(rows, row, -1) : null)
