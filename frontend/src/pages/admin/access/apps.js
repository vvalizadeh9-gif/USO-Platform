/**
 * UEP's apps as Access lists them (UEP-84): the tabs of each app under the
 * names people see. The keys and what each allows come from the server's
 * catalogue; a key this list does not know is listed last in its app.
 */
const LIST = [
  { id: 'explorer', name: 'Explorer', icon: 'explorer', does: 'Every site and village, with its full record', tabs: [
    [['explorer', 'Sites and villages'], ['explorer_all_sites', 'Sites outside their provinces']]] },
  { id: 'drive', name: 'Drive test', icon: 'drive-test', does: 'Health checks and drive tests', tabs: [
    [['hc_assign', 'Health check: assign'], ['hc_results', 'Health check: results'], ['dt_assignment', 'Drive test: assign'], ['dt_review', 'Drive test: review'], ['submissions', 'Submissions to ICT'], ['hc_problematic', 'Health check: problem sites'], ['dt_history', 'History']],
    [['my_health_check', 'My health checks'], ['my_drive_tests', 'My drive tests'], ['my_submissions', 'My submissions'], ['fix_queue', 'Fix queue']],
    [['field_results', 'Send field results'], ['dt_evidence', 'Drive test files'], ['reassign_work', 'Move work to another contractor']]] },
  { id: 'acceptance', name: 'Acceptance', icon: 'acceptance', does: 'ICT and CRA acceptance of each village', tabs: [
    [['ict_results', 'ICT results'], ['cra_results', 'CRA results'], ['ict_validation', 'ICT validation'], ['cra_validation', 'CRA validation'], ['my_basket', 'My basket']],
    [['acceptance_workspace', 'Village records'], ['scan_upload', 'Upload scans']]] },
  { id: 'plan', name: 'Monthly plan', icon: 'monthly-plan', does: 'Internal and contractor plans', tabs: [
    [['monthly_plan_queue', 'Plans'], ['internal_pip', 'Internal PIP and history']],
    [['contractor_plan', 'Share a target'], ['plan_approvals', 'Set the PIPs']]] },
  { id: 'insights', name: 'Insights', icon: 'insights', does: 'Dashboards, performance and gaps', tabs: [
    [['insights_drive_test', 'Drive test'], ['insights_acceptance', 'Acceptance'], ['insights_status', 'Status'], ['insights_map', 'Map'], ['insights_activity', 'Activity'], ['insights_ranking', 'Ranking'], ['insights_contractors', 'Contractors'], ['insights_budget', 'Budget'], ['po_calculation', 'PO calculation'], ['lifecycle_gaps', 'Lifecycle gaps'], ['exports', 'Excel exports']],
    [['mojri_section', 'Mojri figures'], ['acceptance_target', 'Acceptance target'], ['acceptance_baskets', 'Acceptance baskets (retired)']]] },
  { id: 'data', name: 'Data', icon: 'data', does: 'Imports and checks', tabs: [
    [['cpm_import', 'CPM import'], ['cpm_change_requests', 'CPM changes'], ['cpm_changes', 'What the CPM changed'], ['mojri_upload', 'Mojri tracker'], ['import_history', 'Import history'], ['data_import', 'Data import'], ['budget_sources', 'Budget files'], ['kpi_mapping', 'Province owners']]] },
  { id: 'admin', name: 'Admin', icon: 'admin', does: 'People, settings and health', tabs: [
    [['admin_overview', 'Today'], ['users', 'People'], ['access', 'Access'], ['province_assignments', 'Provinces'], ['assignment_owner', 'Assignment owner'], ['contractors', 'Contractors'], ['user_activity', 'User activity'], ['sla_policies', 'SLA'], ['problem_categories', 'Problem categories'], ['reasons', 'Reasons'], ['mojri_template', 'Mojri template'], ['signin_settings', 'Sign-in page'], ['system_health', 'System health'], ['backup_files', 'Backup files'], ['audit_log', 'History']],
    [['provinces', 'Province names'], ['action_sla', 'Old action limits']]] },
]
const APP_OF = { Explorer: 'explorer', 'Drive test': 'drive', Acceptance: 'acceptance', Planning: 'plan', Insights: 'insights', Admin: 'admin' }

/** Given on a page of its own (Assignment owner), to one person, so Access
 * neither lists nor changes it. */
export const GIVEN_ELSEWHERE = new Set(['assign_all_provinces'])

export const LEVELS = ['none', 'view', 'edit']
export const LEVEL_NAME = { none: 'Off', view: 'See', edit: 'Change' }

/** The catalogue as `[{ id, name, icon, does, tabs: [{ key, name, levels, about }], groups }]`. */
export function appsOf(catalogue) {
  const byKey = new Map(catalogue.map((f) => [f.key, f]))
  const known = new Set(LIST.flatMap((app) => app.tabs.flat().map(([key]) => key)))
  const tab = (feature, name) => ({ key: feature.key, name, levels: feature.levels, about: feature.description })
  return LIST.map(({ tabs, ...app }) => {
    const others = catalogue.filter((f) => !known.has(f.key) && !GIVEN_ELSEWHERE.has(f.key) && (APP_OF[f.app] ?? 'admin') === app.id)
    const groups = [...tabs.map((g) => g.filter(([key]) => byKey.has(key)).map(([key, name]) => tab(byKey.get(key), name))), others.map((f) => tab(f, f.label))]
      .filter((g) => g.length)
    return { ...app, groups, tabs: groups.flat() }
  }).filter((app) => app.tabs.length)
}

/** The most a tab can give, up to `level`. */
export const upTo = (tab, level) => LEVELS.slice(0, LEVELS.indexOf(level) + 1).reverse().find((l) => l === 'none' || tab.levels.includes(l))

/** The keys whose level differs, with the level in `after`. */
export const changesOf = (before, after) => Object.fromEntries(
  Object.entries(after).filter(([key, level]) => level !== (before[key] ?? 'none')),
)

/** Administrators can always open and change People and Access. */
export const KEEPS = { Admin: ['users', 'access'] }
