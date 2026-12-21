// Ranking (UEP-70): the pure rules the butterfly board draws by. The server
// sends every person's qty approved and 0-100 score; ranking and the bar
// widths are worked out here.

export const GROUPS = [
  { key: 'contractor', label: 'Contractors' },
  { key: 'coordinator', label: 'Coordinators' },
  { key: 'regional_manager', label: 'Regional managers' },
]
export const TECHS = [{ key: 'ict', label: 'ICT' }, { key: 'cra', label: 'CRA' }, { key: 'both', label: 'ICT + CRA' }]
export const RANK_BY = [{ key: 'score', label: 'Score' }, { key: 'qty', label: 'Qty approved' }]
export const PARTS = [
  { key: 'plan', label: 'Plan', max: 40, tone: 'plan' },
  { key: 'completion', label: 'Completion', max: 40, tone: 'done' },
  { key: 'quality', label: 'Quality', max: 20, tone: 'quality' },
]

const pick = (list, value, fallback) => (list.some((o) => o.key === value) ? value : fallback)

/** What the query string says; anything unknown falls back to the default. */
export function readState(params, now) {
  const month = Number.parseInt(params.get('month'), 10)
  const year = Number.parseInt(params.get('year'), 10)
  return {
    tech: pick(TECHS, params.get('tech'), 'both'),
    by: pick(RANK_BY, params.get('by'), 'score'),
    year: year >= 1398 ? year : now.year,
    // 0 is the year to date.
    month: params.has('month') ? (month >= 0 && month <= 12 ? month : now.month) : now.month,
  }
}

export function writeState(state, now) {
  const out = new URLSearchParams()
  if (state.tech !== 'both') out.set('tech', state.tech)
  if (state.by !== 'score') out.set('by', state.by)
  if (state.year !== now.year) out.set('year', String(state.year))
  if (state.month !== now.month) out.set('month', String(state.month))
  return out
}

/** Best first by the chosen measure; the other one breaks a tie, then the name. */
export function rankPeople(people, by) {
  const other = by === 'score' ? 'qty' : 'score'
  const sorted = [...people].sort((a, b) =>
    b[by] - a[by] || b[other] - a[other] || a.name.localeCompare(b.name))
  return sorted.map((p, i) => ({ ...p, rank: i + 1, last: sorted.length > 1 && i === sorted.length - 1 }))
}

/** Bar widths in %: qty against the group's best, each score part of 100. */
export function widths(person, best) {
  return {
    qty: best > 0 ? (person.qty / best) * 100 : 0,
    parts: PARTS.map((p) => ({ ...p, value: person.parts?.[p.key] ?? 0, width: person.parts?.[p.key] ?? 0 })),
  }
}

export const partsText = (person) => PARTS
  .filter((p) => person.parts?.[p.key] != null)
  .map((p) => `${p.label} ${person.parts[p.key]} of ${p.max}`).join(', ')
