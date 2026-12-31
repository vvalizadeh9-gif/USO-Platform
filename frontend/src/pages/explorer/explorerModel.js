/**
 * Explorer's words and order (UEP-11, UEP-81), shared by the list and the site
 * page and kept apart from the components so they can be tested on their own.
 * Day counts, statuses and step states are the server's; nothing here counts.
 */
import { FEATURE, can } from '../../lib/access'
import { mayAssign } from '../dtapp/assignProcess'

/** The stages in lifecycle order: the name, and the sentence on the site page. */
const STAGES = Object.freeze({
  on_air: { name: 'Not on air', icon: 'site', story: 'Waiting for on air' },
  health_check: { name: 'Health check', icon: 'health-check', story: 'Waiting for the health check' },
  assigned: { name: 'Assignment', icon: 'dt-assign', story: 'Waiting for a drive test contractor' },
  dt_done: { name: 'Drive test', icon: 'drive-test', story: 'Waiting for the drive test' },
  sent_to_ict: { name: 'Not sent to ICT', icon: 'submissions', story: 'Waiting to be sent to ICT' },
  acceptance: { name: 'Acceptance', icon: 'acceptance', story: 'Waiting for ICT and CRA' },
  done: { name: 'Accepted', icon: 'approved', story: 'Every village is approved by ICT and CRA' },
})
export const STAGE_KEYS = Object.freeze(Object.keys(STAGES))
export const stageName = (key) => STAGES[key]?.name ?? '—'
export const stageIcon = (key) => STAGES[key]?.icon ?? 'clock'
export const stageStory = (key) => STAGES[key].story

/** The six marks of a stage: done before the open one, all done when accepted. */
export function stageMarks(key) {
  const at = STAGE_KEYS.indexOf(key)
  return STAGE_KEYS.slice(0, -1).map((_, i) => (i < at ? 'did' : i === at ? 'now' : ''))
}

export const plural = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`
export const lateText = (days) => `${plural(days, 'day')} late`

/** The stage of a site page's `status`. */
export const stageOf = (status) => (status.state === 'done' ? 'done' : status.step)

export const AUTHORITIES = Object.freeze(['ict', 'cra'])

const SIDE_RANK = { rejected: 0, pending: 1, approved: 2 }
const worstSide = (village) => Math.min(...AUTHORITIES.map((a) => SIDE_RANK[village[a].status]))

/** Rejected, then pending, then approved -- the worse of the two sides decides
 * -- then village code. */
export function orderVillages(villages) {
  return [...villages].sort(
    (a, b) => worstSide(a) - worstSide(b) || String(a.code ?? '').localeCompare(String(b.code ?? '')),
  )
}

/** A side in one word. */
export function sideName(side) {
  if (side.phase === 'not_filed') return 'Not filed'
  return { approved: 'Approved', pending: 'Pending', rejected: 'Rejected' }[side.status]
}

/** The workflow forms of the site, each gated as the pipeline pages gate it.
 * Assignment is offered only where the server takes it. */
const ASSIGNABLE_STAGES = new Set(['Ready for Assignment', 'Returned by Contractor'])

export function workflowActions(user, workflow) {
  const role = user?.role?.name
  const stage = workflow?.current_stage
  return {
    assign: mayAssign(user, 'dt') && ASSIGNABLE_STAGES.has(stage),
    submitDt: ['PM', 'Contractor'].includes(role) && stage === 'Assigned',
    returnToCoordinator: role === 'Contractor' && stage === 'Assigned',
    review: can(user, FEATURE.DT_REVIEW, 'edit') && stage === 'DT Submitted' && Boolean(workflow?.active_drive_test_id),
  }
}

/** Correct record: a PM, and a coordinator in the own provinces. */
export const mayCorrect = (user) => ['PM', 'Coordinator'].includes(user?.role?.name)

/**
 * The one next step of a site, named by what it does: `{ label, to }` leads to
 * the page of that work with the site already found, `{ label }` alone opens
 * the PM's own upload, which has no page. Null when there is nothing to do.
 */
export function nextStep(actions, { id, site_code: code }) {
  const find = `q=${encodeURIComponent(code)}`
  if (actions.assign) return { label: 'Assign drive test', to: `/drive-test?tab=assign&${find}` }
  if (actions.review) return { label: 'Review drive test', to: `/drive-test?tab=tests&${find}` }
  if (actions.returnToCoordinator) return { label: 'Send drive test', to: `/my-drive-tests?item=${id}` }
  return actions.submitDt ? { label: 'Send drive test' } : null
}
