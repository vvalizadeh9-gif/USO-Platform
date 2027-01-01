// Turning an audit row into a sentence an administrator can read.
//
// This used to *infer* what had happened from the shape of `new_value` and the
// wording of a free-text `reason`, in a switch with one branch per entity type.
// That was the only place the verb existed, so nothing could be filtered or
// counted by it, and any event nobody had written a branch for came out
// described wrongly — confidently, and in a table that looks authoritative.
//
// The backend now records an `action` from a closed vocabulary (see
// app/core/audit_actions.py). This file's job is only to phrase it. The
// important consequence is the fallback: an action this file has never seen
// still renders as a readable sentence naming the actor and the record, so the
// backend can add one without the audit screen going quiet about it.

import { formatNumber } from './numbers'

const ENTITY_LABELS = {
  User: 'user',
  PasswordResetRequest: 'a password reset request',
  CpmChangeRequest: 'a CPM change request',
  CpmDataWipe: 'all CPM data',
  CpmImportBatch: 'a CPM import',
  WorkItem: 'work item',
  WorkItemBulk: 'a bulk assignment',
  HcAssignment: 'health check assignment',
  HcTask: 'health check task',
  HcRemediation: 'a health check fix',
  DriveTest: 'a drive test',
  Acceptance: 'an acceptance record',
  AcceptanceSubmission: 'an acceptance submission',
  AllDataWipe: 'all data',
  ProvinceCoordinator: 'the provinces of coordinators',
  ProvinceMapping: 'a province',
  ProblemCategory: 'problem category',
  SlaPolicy: 'the SLA days',
  ActionQueueSla: 'the SLA days',
  mojri_import_run: 'a Mojri list',
}

// How each action reads in a sentence, after the actor's name. Present tense,
// past form: "Maryam suspended user #7".
const ACTION_PHRASES = {
  LOGIN_SUCCESS: 'signed in',
  LOGIN_FAILED: 'failed to sign in',
  LOGOUT: 'signed out',
  PASSWORD_CHANGED: 'changed their password',
  PASSWORD_RESET: 'reset the password for',
  PASSWORD_RESET_REQUESTED: 'requested a password reset',

  USER_CREATED: 'created',
  USER_UPDATED: 'updated',
  USER_ACTIVATED: 'activated',
  USER_DEACTIVATED: 'deactivated',
  USER_SUSPENDED: 'suspended',
  USER_REACTIVATED: 'reactivated',
  USER_ROLE_CHANGED: 'changed the role of',
  USER_ACCESS_CHANGED: 'changed the access of',

  CREATED: 'created',
  UPDATED: 'updated',
  DELETED: 'deleted',
  IMPORTED: 'imported',
  SUBMITTED: 'submitted',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  RETURNED: 'returned',
  ASSIGNED: 'assigned',
  REVIEWED: 'reviewed',
  UNDONE: 'undid',
  DATA_WIPED: 'erased',
}

// About the person who acted, not about a record.
const AUTH_ACTIONS = [
  'LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT',
  'PASSWORD_CHANGED', 'PASSWORD_RESET', 'PASSWORD_RESET_REQUESTED',
]

// An action the backend has added and this file has not: MY_NEW_ACTION becomes
// "My new action" rather than a blank cell.
function humanise(action) {
  if (!action) return ''
  const words = String(action).toLowerCase().split('_').filter(Boolean).join(' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function entityLabel(entityType) {
  return ENTITY_LABELS[entityType] || entityType
}

// The extra clause that makes a row worth reading — what was assigned, what
// decision was recorded, how much was erased. Everything else is in the
// expandable before/after panel; this is only what belongs on one line.
function detail(entry) {
  const nv = entry.new_value || {}

  switch (entry.entity_type) {
    case 'AllDataWipe':
    case 'CpmDataWipe': {
      const total = Object.values(nv).reduce((sum, v) => sum + (Number(v) || 0), 0)
      return `${formatNumber(total)} records removed`
    }
    case 'CpmImportBatch':
      return [nv.filename, nv.rows != null ? `${formatNumber(nv.rows)} rows` : null]
        .filter(Boolean).join(', ')
    case 'WorkItemBulk':
      return nv.count != null ? `${formatNumber(nv.count)} work items` : ''
    case 'Acceptance':
      return `ICT: ${nv.ict || '—'}, CRA: ${nv.cra || '—'}`
    case 'HcTask':
      return nv.overall_result || nv.problem_category || ''
    case 'User':
      return nv.username || ''
    default:
      return nv.status || nv.review_status || nv.decision || ''
  }
}

// Actions whose record says more than its number would.
const quoted = (name) => (name ? ` “${name}”` : '')
const SAID = {
  'access.role_grant_changed': (nv) => `changed what the role${quoted(nv.role)} opens`,
  'access.role_created': (nv) => `made the role${quoted(nv.role)}`,
  'access.role_deleted': (nv, ov) => `deleted the role${quoted(nv.role ?? ov.role)}`,
  'access.user_override_changed': (nv) => `changed what${quoted(nv.user) || ' a person'} opens`,
  'access.user_override_expired': (nv) => `saw the extra access of${quoted(nv.user) || ' a person'} end`,
  'today.unknown_name_closed': (nv) => `closed the sign-ins as${quoted(nv.username)}`,
  'today.account_kept': (nv, ov, entry) => (entry.reason ? entry.reason.replace(/^K/, 'k') : 'kept an unused account'),
  'signin_settings.changed': () => 'changed the sign-in page',
  'contractor.created': (nv) => `added the contractor${quoted(nv.name)}`,
  'contractor.visibility_changed': (nv, ov, entry) => `changed the jobs of contractor #${entry.entity_id}`,
  'reason.created': (nv) => `added the reason${quoted(nv.label ?? nv.name)}`,
  'reason.changed': (nv) => `changed the reason${quoted(nv.label ?? nv.name)}`,
  'budget.file_added': (nv) => `brought in the budget file${quoted(nv.source)}`,
  'budget.file_taken_out': (nv) => `took the budget file${quoted(nv.source)} back out`,
  'data_import.previewed': () => 'looked at a file of drive tests and letters',
  'data_import.applied': () => 'brought in drive tests and letters',
  'data_import.undone': () => 'took an import back out',
  'backup_file.made': () => 'made a copy of UEP',
  'backup_file.downloaded': () => 'downloaded a copy of UEP',
  'backup_file.deleted': () => 'deleted a copy of UEP',
  'backup_file.password_set': () => 'set the password of the nightly copies',
  'backup_file.restored': (nv) => `put back the copy of UEP ${nv.filename ?? ''}`.trim(),
  BACKUP_CONFIRMED: (nv) => `confirmed the backup of ${nv.confirmed_on ?? 'that day'}`,
}

/**
 * Who did it and what they did, as the two parts of one sentence.
 * @returns {{ who: string, did: string }}
 */
export function auditWords(entry) {
  const nv = entry.new_value || {}
  const who = entry.user_full_name || 'System'
  const phrase = ACTION_PHRASES[entry.action] || humanise(entry.action).toLowerCase()

  // The authentication events are about the actor themselves, so naming the
  // "user #7" they acted on would be saying the same person twice.
  if (AUTH_ACTIONS.includes(entry.action)) {
    // An administrator acting on another person's account.
    if (entry.action === 'PASSWORD_RESET') return { who, did: `reset the password for "${nv.username || 'a user'}"` }
    // A name nobody has resolves to no user: what was typed is all there is,
    // and without it a run of such lines would hide a list being tried.
    const typed = entry.user_full_name || nv.username || nv.identifier || 'Someone'
    // Only a refused sign-in has a reason that adds something.
    const why = entry.action === 'LOGIN_FAILED' && entry.reason ? ` (${entry.reason})` : ''
    return { who: typed, did: `${phrase}${why}` }
  }

  const said = SAID[entry.action]
  if (said) return { who, did: said(nv, entry.old_value || {}, entry) }
  const idPart = entry.entity_id != null ? ` #${entry.entity_id}` : ''
  const extra = detail(entry)
  return { who, did: `${phrase} ${entityLabel(entry.entity_type)}${idPart}${extra ? ` (${extra})` : ''}` }
}

export function describeAuditEntry(entry) {
  if (!entry) return ''
  const { who, did } = auditWords(entry)
  return `${who} ${did}`
}
