// The words and facts the Fix queue, the fix team's Home and the PM's problem
// sites share (UEP-130).
import { FEATURE as F, can } from '../../../lib/access'
import { roleLabel } from '../../../lib/roles'
import { plural, teamLabel } from '../words'

const DAY = 86400000

/** The PM and the coordinator chosen in Admin: the only two who send a problem
 * from one team to another and confirm that it is fixed. */
export const seesProblems = (user) => (user?.role?.name === 'PM' && can(user, F.HC_PROBLEMATIC)) || can(user, F.ASSIGN_ALL_PROVINCES)
export const movesProblems = (user) => (user?.role?.name === 'PM' && can(user, F.HC_PROBLEMATIC, 'edit')) || can(user, F.ASSIGN_ALL_PROVINCES, 'edit')

/** From this many moves on a site is listed on its own. The server's number. */
export const MANY_MOVES = 3

export const isLate = (fix) => fix.days_late > 0
/** The days its owner has for it. */
export const allowedOf = (fix) => (fix.due_at && fix.opened_at ? Math.max(1, Math.round((new Date(fix.due_at) - new Date(fix.opened_at)) / DAY)) : null)
/** Whole days to the due day; null without one. */
export const daysLeft = (fix) => {
  const due = fix.due_at ? new Date(fix.due_at).getTime() : NaN
  return Number.isNaN(due) ? null : Math.max(Math.ceil((due - Date.now()) / DAY), 0)
}

export const PM_NAME = 'PM and coordinator'
/** Who has it: the team, by its role. */
export const holderOf = (fix) => (fix.with_pm ? PM_NAME : teamLabel(fix.owner_role) || 'Nobody')
export const problemOf = (fix) => fix.issue || fix.category || ''

/** A person's role as the journey says it. */
export const roleWords = (role) => (role === 'PM' ? 'PM' : roleLabel(role) || '')

export const NEXT_CHECK = {
  to_confirm: { text: 'PM confirms first' },
  waiting: { text: 'Waiting for the check' },
  passed: { text: 'Passed', tone: 'good' },
  came_back: { text: 'Came back', tone: 'bad' },
}

export const dueText = (fix) => {
  if (isLate(fix)) return `${plural(fix.days_late, 'day')} late`
  const left = daysLeft(fix)
  if (left === null) return ''
  return left === 0 ? 'Due today' : `Due in ${plural(left, 'day')}`
}
