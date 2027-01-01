/**
 * Who may use which feature of UEP (UEP-25).
 *
 * Access is managed in Admin › Access and read from GET /me/access, which
 * AuthContext loads on page load and every 5 minutes and attaches to the
 * signed-in user as `user.access`:
 *
 *   { features: { explorer: 'view', hc_assign: 'edit', … },
 *     hidden_in_menus: ['insights_drive_test', …],
 *     exceptions: [...], landing: 'standard', role: 'PM', data_scope_type: 'all' }
 *
 * The launcher, Home's Apps panel, the rails, the route guards and the pages
 * ask this module, never a role list of their own. The server re-checks every
 * feature on every request; this only shapes what is offered.
 *
 * A feature in `hidden_in_menus` may be opened by URL but is not offered in
 * navigation (the old "direct" entries: Admin keeps the API access it had).
 *
 * accessMatrix.json is no longer read here: it is the day-one seed, used by
 * tests only.
 */

export const FEATURE = Object.freeze({
  /** Insights: one per page (UEP-84). */
  INSIGHTS_DRIVE_TEST: 'insights_drive_test',
  INSIGHTS_ACCEPTANCE: 'insights_acceptance',
  INSIGHTS_STATUS: 'insights_status',
  INSIGHTS_MAP: 'insights_map',
  INSIGHTS_BUDGET: 'insights_budget',
  INSIGHTS_CONTRACTORS: 'insights_contractors',
  BUDGET_SOURCES: 'budget_sources',
  /** The PO calculation page: prices, new POs, contractors. Admin only. */
  PO_CALCULATION: 'po_calculation',
  INSIGHTS_ACTIVITY: 'insights_activity',
  INSIGHTS_RANKING: 'insights_ranking',
  LIFECYCLE_GAPS: 'lifecycle_gaps',
  /** The "ICT vs CRA vs Mojri tracker" card on Lifecycle Gaps. */
  MOJRI_SECTION: 'mojri_section',
  EXPLORER: 'explorer',
  EXPLORER_ALL_SITES: 'explorer_all_sites',
  ACCEPTANCE_WORKSPACE: 'acceptance_workspace',
  /** Acceptance: one per page (UEP-84). */
  ICT_RESULTS: 'ict_results',
  CRA_RESULTS: 'cra_results',
  ICT_VALIDATION: 'ict_validation',
  CRA_VALIDATION: 'cra_validation',
  MY_BASKET: 'my_basket',
  ACCEPTANCE_BASKETS: 'acceptance_baskets',
  MONTHLY_PLAN_QUEUE: 'monthly_plan_queue',
  INTERNAL_PIP: 'internal_pip',
  /** Acceptance › Submissions (UEP-21); acting is PM and the owner only. */
  SUBMISSIONS: 'submissions',
  /** Drive test: one per page (UEP-84). */
  HC_ASSIGN: 'hc_assign',
  /** Assign in all provinces: held only by the assignment owner, a coordinator the PM chooses. */
  ASSIGN_ALL_PROVINCES: 'assign_all_provinces',
  /** Admin › People › Assignment owner: choose that coordinator. */
  ASSIGNMENT_OWNER: 'assignment_owner',
  HC_RESULTS: 'hc_results',
  HC_PROBLEMATIC: 'hc_problematic',
  DT_HISTORY: 'dt_history',
  DT_ASSIGNMENT: 'dt_assignment',
  DT_REVIEW: 'dt_review',
  DT_EVIDENCE: 'dt_evidence',
  FIELD_RESULTS: 'field_results',
  MY_HEALTH_CHECK: 'my_health_check',
  MY_DRIVE_TESTS: 'my_drive_tests',
  MY_SUBMISSIONS: 'my_submissions',
  FIX_QUEUE: 'fix_queue',
  REASSIGN_WORK: 'reassign_work',
  SCAN_UPLOAD: 'scan_upload',
  CONTRACTOR_PLAN: 'contractor_plan',
  PLAN_APPROVALS: 'plan_approvals',
  ACCEPTANCE_TARGET: 'acceptance_target',
  KPI_MAPPING: 'kpi_mapping',
  EXPORTS: 'exports',
  USERS: 'users',
  ACCESS: 'access',
  PROVINCE_ASSIGNMENTS: 'province_assignments',
  /** Admin › Contractors (UEP-31): who appears in Drive test. */
  CONTRACTORS: 'contractors',
  SLA_POLICIES: 'sla_policies',
  /** Admin › Sign-in page (UEP-26). */
  SIGNIN_SETTINGS: 'signin_settings',
  PROBLEM_CATEGORIES: 'problem_categories',
  REASONS: 'reasons',
  PROVINCES: 'provinces',
  ACTION_SLA: 'action_sla',
  CPM_IMPORT: 'cpm_import',
  IMPORT_HISTORY: 'import_history',
  CPM_CHANGE_REQUESTS: 'cpm_change_requests',
  /** Admin › Data › What changed: one CPM file against the one before it. */
  CPM_CHANGES: 'cpm_changes',
  /** Admin › Data import (UEP-29). */
  DATA_IMPORT: 'data_import',
  MOJRI_UPLOAD: 'mojri_upload',
  MOJRI_TEMPLATE: 'mojri_template',
  ADMIN_OVERVIEW: 'admin_overview',
  SYSTEM_HEALTH: 'system_health',
  /** Admin › System › Backup (UEP-98): Admin only. */
  BACKUP_FILES: 'backup_files',
  AUDIT_LOG: 'audit_log',
  /** Admin › User activity (UEP-48): PM only. */
  USER_ACTIVITY: 'user_activity',
})

/** The pre-UEP-25 name, kept so area checks read as they did. */
export const AREA = FEATURE

const RANK = { none: 0, view: 1, edit: 2 }

/** The access object, from a user (`user.access`) or an access object itself. */
export function accessOf(subject) {
  if (!subject) return null
  if (subject.features) return subject
  return subject.access || null
}

/** 'none' | 'view' | 'edit'. */
export function levelOf(subject, feature) {
  return accessOf(subject)?.features?.[feature] || 'none'
}

/** Whether the user holds at least `level` on `feature` (by link or by URL). */
export function can(subject, feature, level = 'view') {
  return RANK[levelOf(subject, feature)] >= RANK[level]
}

/** Whether navigation offers `feature`: allowed, and not hidden in menus. */
export function isOffered(subject, feature, level = 'view') {
  if (!can(subject, feature, level)) return false
  return !(accessOf(subject)?.hidden_in_menus || []).includes(feature)
}

/** Whether the user may open `area` (the pre-UEP-25 name for `can`). */
export function canAccess(subject, area) {
  return can(subject, area)
}

/** 'standard' | 'region' | 'work' | an app route such as '/explorer'. */
export function landingFor(subject) {
  return accessOf(subject)?.landing || 'standard'
}

/**
 * A navigation requirement, as written in the app registry and route guards:
 * `'explorer'`, `['hc_assign', 'edit']`, `{ any: [...] }`, or a function of the user.
 * `offered` asks for the menu answer (hidden features left out).
 */
export function meets(user, need, { offered = false } = {}) {
  if (!need) return true
  if (typeof need === 'function') return Boolean(need(user))
  if (typeof need === 'string') return offered ? isOffered(user, need) : can(user, need)
  if (Array.isArray(need)) {
    const [feature, level = 'view'] = need
    return offered ? isOffered(user, feature, level) : can(user, feature, level)
  }
  if (need.any) return need.any.some((n) => meets(user, n, { offered }))
  if (need.all) return need.all.every((n) => meets(user, n, { offered }))
  return false
}
