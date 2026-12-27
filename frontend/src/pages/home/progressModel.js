// What Home's Drive test, Acceptance and Monthly plan cards say when no filter
// is on: the unfinished work (GET /me/home `progress`), grouped by who holds
// it. Kept apart from the card so the rules are tested on their own.

/** Staff drive-test steps, in the order a site passes through them. */
const STAFF_STEPS = [
  { key: 'hc_assign', label: 'To assign for health check', tone: 'own', to: '/health-check?tab=assign' },
  { key: 'hc_check', label: 'In health check', tone: 'other', to: '/health-check?tab=checks' },
  { key: 'hc_review', label: 'Health check to review', tone: 'own', to: '/health-check?tab=checks&filter=to_decide' },
  { key: 'fix', label: 'Problem being fixed', tone: 'rest', to: '/health-check?tab=remediation' },
  { key: 'dt_assign', label: 'To assign for drive test', tone: 'own', to: '/drive-test?tab=assign' },
  { key: 'dt_test', label: 'With drive test contractor', tone: 'other', to: '/drive-test?tab=in-progress' },
  { key: 'dt_review', label: 'Drive test to review', tone: 'own', to: '/drive-test?tab=tests&view=review' },
]

const CONTRACTOR_STEPS = [
  { key: 'hc_submit', label: 'Health check to submit', tone: 'own', to: '/my-health-check' },
  { key: 'dt_todo', label: 'Drive test to do', tone: 'own', to: '/my-drive-tests?tab=todo&status=with_contractor' },
  { key: 'dt_redo', label: 'Sent back to redo', tone: 'own', to: '/my-drive-tests?tab=todo&status=sent_back' },
  { key: 'dt_review', label: 'Waiting for review', tone: 'rest', to: '/my-drive-tests?tab=submitted' },
]

const STAFF_HOLDERS = [
  { key: 'own', label: 'Your action', note: 'Assign and review' },
  { key: 'other', label: 'With contractors', note: 'Health check and drive test' },
  { key: 'rest', label: 'With teams', note: 'Problems being fixed' },
]

const CONTRACTOR_HOLDERS = [
  { key: 'own', label: 'Your action', note: 'Health check and drive test' },
  { key: 'rest', label: 'Waiting for review', note: 'With PM or coordinator' },
]

const STAFF_ACCEPTANCE = [
  { key: 'both', label: 'Waiting on both', note: 'ICT and CRA not approved', tone: 'own', to: '/filing' },
  { key: 'ict_only', label: 'Waiting on ICT only', note: 'CRA approved', tone: 'other', to: '/filing?authority=ICT' },
  { key: 'cra_only', label: 'Waiting on CRA only', note: 'ICT approved', tone: 'rest', to: '/filing?authority=CRA' },
]

const CONTRACTOR_ACCEPTANCE = [
  { key: 'yours', label: 'Yours to act on', note: 'Rejected or returned to you', tone: 'own', to: '/filing?tab=rejected' },
  { key: 'elsewhere', label: 'Rejected, being handled', note: 'With PM or a team', tone: 'rest', to: '/filing' },
  { key: 'waiting', label: 'Waiting on ICT and CRA', note: 'Filed or in review', tone: 'other', to: '/filing?tab=waiting' },
]

/** Queues a summary card already counts; the rest keep their own row. */
const COUNTED = {
  drive_test: new Set(['hc_assign', 'hc_review', 'hc_submit', 'dt_assign', 'dt_review', 'dt_todo', 'dt_redo', 'dt_with_contractors', 'fixes_open']),
  acceptance: new Set(['ict_pending', 'cra_pending', 'ict_case_waiting', 'cra_case_waiting', 'case_rejected_contractor', 'case_returned']),
}

const counts = (breakdown) => Object.fromEntries(breakdown.parts.map((p) => [p.key, p.count]))

const withCounts = (defs, breakdown) => {
  const by = counts(breakdown)
  return defs.map((d) => ({ ...d, count: by[d.key] || 0 }))
}

/** A group's rows that the summary does not already count. */
export function extraTickets(group) {
  const counted = COUNTED[group.key]
  return (group.tickets || []).filter((t) => t.count > 0 && !counted?.has(t.queue_key))
}

function driveTestCard(breakdown, contractor) {
  const steps = withCounts(contractor ? CONTRACTOR_STEPS : STAFF_STEPS, breakdown)
  const parts = (contractor ? CONTRACTOR_HOLDERS : STAFF_HOLDERS).map((holder) => ({
    ...holder,
    tone: holder.key,
    count: steps.filter((s) => s.tone === holder.key).reduce((n, s) => n + s.count, 0),
  }))
  return {
    note: contractor ? 'Assigned to you, not yet done' : 'On air, not yet tested',
    total: breakdown.total,
    unit: breakdown.total === 1 ? 'site' : 'sites',
    parts,
    steps,
  }
}

function acceptanceCard(breakdown, contractor) {
  return {
    note: 'Tested, not yet finalized',
    total: breakdown.total,
    unit: breakdown.total === 1 ? 'village' : 'villages',
    parts: withCounts(contractor ? CONTRACTOR_ACCEPTANCE : STAFF_ACCEPTANCE, breakdown),
  }
}

/** Monthly plan has no progress of its own: its rows are the parts. */
function planCard(group) {
  const tickets = group.tickets.filter((t) => t.count > 0)
  const total = tickets.reduce((n, t) => n + t.count, 0)
  return {
    note: 'Waiting for you',
    total,
    unit: 'to do',
    parts: tickets.map((t, i) => ({
      key: t.queue_key, label: t.short_label, note: t.late > 0 ? `${t.late} late` : 'On time',
      tone: i === 0 ? 'own' : 'other', count: t.count, ticket: t,
    })),
  }
}

/** The summary card for a group, or null when the group keeps its plain rows. */
export function summaryCard(group, progress, contractor) {
  if (!progress) return null
  if (group.key === 'drive_test') return driveTestCard(progress.drive_test, contractor)
  if (group.key === 'acceptance') return acceptanceCard(progress.acceptance, contractor)
  return planCard(group)
}

/** Whether there is anything unfinished to draw. */
export const hasUnfinished = (progress) => Boolean(progress && (progress.drive_test.total || progress.acceptance.total))
