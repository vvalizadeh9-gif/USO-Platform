/**
 * The SLA page's steps (UEP-84): UEP's step keys (services/sla_policy.py) in
 * the order the work happens, and the days they add up to.
 *
 * `lane`: main = the journey itself, cra = at the same time as ICT, extra =
 * adds days when it happens, watch = a reminder that adds none.
 */
export const STAGES = [
  { id: 'hc', name: 'Health check', icon: 'pulse' },
  { id: 'dt', name: 'Drive test', icon: 'car' },
  { id: 'ac', name: 'Acceptance', icon: 'approved' },
  { id: 'mp', name: 'Monthly plan', icon: 'calendar' },
]
export const MONTH = 'mp'
const REPAIR = 'remediation:'

const STEPS = [
  ['hc_assign', 'hc', 'main', 'Assign the health check', 'PM or coordinator'],
  ['hc_check', 'hc', 'main', 'Do the health check', 'Contractor'],
  ['hc_decide', 'hc', 'main', 'Decide the result', 'PM or coordinator'],
  ['dt_assign', 'dt', 'main', 'Assign the drive test', 'PM'],
  ['dt_test', 'dt', 'main', 'Do the drive test', 'Contractor'],
  ['dt_review', 'dt', 'main', 'Review the drive test', 'PM or coordinator'],
  ['submit_cycle', 'dt', 'watch', 'Send the next batch to ICT', 'Owner'],
  ['mojri_follow_up', 'dt', 'watch', 'Mojri confirmation', 'ICT, outside UEP'],
  ['ict_file', 'ac', 'main', 'File ICT', 'Contractor or coordinator'],
  ['ict_reply', 'ac', 'main', 'ICT decision', 'ICT, outside UEP'],
  ['cra_file', 'ac', 'cra', 'File CRA', 'Contractor or coordinator'],
  ['cra_reply', 'ac', 'cra', 'CRA decision', 'CRA, outside UEP'],
  ['validate', 'ac', 'extra', 'Validate a filing', 'Coordinator'],
  ['refile', 'ac', 'extra', 'File again after a rejection', 'Contractor'],
  ['acceptance_basket', 'ac', 'watch', 'Move on from a basket', 'Owner'],
  ['comment_freshness', 'ac', 'watch', 'Write a new comment', 'Owner'],
  ['pip_share', 'mp', 'main', 'Share the target', 'Contractor'],
  ['pip_answer', 'mp', 'main', 'Answer the PIP', 'Coordinator'],
  ['pip_approve', 'mp', 'main', 'Decide on a comment', 'PM'],
].map(([id, stage, lane, name, who]) => ({ id, stage, lane, name, who }))

const AREAS = { health_check: 'hc', drive_test: 'dt', acceptance: 'ac', monthly_plan: MONTH }

/** GET /admin/sla-policies as rows with days; a repair is its problem
 * category, and a step this page does not know yet is a reminder. */
export function rowsOf(policies) {
  const days = Object.fromEntries(policies.map((p) => [p.step_key, p.days]))
  const known = STEPS.filter((s) => s.id in days).map((s) => ({ ...s, days: days[s.id] }))
  const others = policies.filter((p) => !STEPS.some((s) => s.id === p.step_key)).map((p) => {
    const [who] = p.meta.split(' · ')
    if (p.step_key.startsWith(REPAIR)) return { id: p.step_key, stage: 'hc', lane: 'extra', name: `Repair: ${p.label}`, who, days: p.days }
    return { id: p.step_key, stage: AREAS[p.area] ?? 'ac', lane: 'watch', name: p.label, who, days: p.days }
  })
  return [...known, ...others]
}
export const isRepair = (id) => id.startsWith(REPAIR)

/** Rows one after another from day `from`; each gets the day it starts on. */
function inTurn(rows, from) {
  let day = from
  return rows.map((row) => { const placed = { ...row, from: day }; day += row.days; return placed })
}
const endOf = (rows, from) => (rows.length ? rows.at(-1).from + rows.at(-1).days : from)

/**
 * The journey of one site: every step with the day it starts on. What goes
 * wrong (`on`, step ids) pushes the rest back; ICT and CRA run side by side,
 * so the longer one counts.
 */
export function layOut(rows, on = []) {
  const lane = (stage, name) => rows.filter((r) => r.stage === stage && r.lane === name && (name !== 'extra' || on.includes(r.id)))
  const before = inTurn([...lane('hc', 'main'), ...lane('hc', 'extra'), ...lane('dt', 'main')], 0)
  const start = endOf(before, 0)
  const [file, reply] = lane('ac', 'main')
  const wrong = lane('ac', 'extra')
  const again = wrong.filter((r) => r.id === 'refile')
  const ict = inTurn([
    file, ...wrong.filter((r) => r.id !== 'refile'), reply, ...again,
    ...again.map(() => ({ ...reply, id: 'reply-again', name: 'ICT decision, second time', lane: 'extra', copy: true })),
  ].filter(Boolean), start)
  const cra = inTurn(lane('ac', 'cra'), start)
  return { steps: [...before, ...ict, ...cra], total: Math.max(endOf(ict, start), endOf(cra, start)) }
}
export const monthOf = (rows) => inTurn(rows.filter((r) => r.stage === MONTH && r.lane === 'main'), 0)

/** From the first day to the last of some placed rows. */
export const spanOf = (rows) => (rows.length ? Math.max(...rows.map((r) => r.from + r.days)) - Math.min(...rows.map((r) => r.from)) : 0)
/** Whole weeks that hold this many days, with a day to spare. */
export const weeksFor = (days) => Math.ceil((days + 1) / 7) * 7
