import { roleLabel } from '../../../lib/roles'

/**
 * The roles as people pick them (UEP-84). Six roles repair things or hold a
 * basket; they are one choice, "Fix team", with a speciality. Behind it each
 * stays a role of its own. A role made in Access is listed after the others.
 */
export const SPECIALITIES = {
  CpgPower: 'CPG Power',
  CpgRolloutPM: 'CPG Rollout',
  ManagedService: 'Managed Service',
  NwgPlanning: 'NWG Planning',
  HuaweiCleanup: 'Huawei Cleanup',
  CpgPso: 'CPG PSO',
}
export const FIX_TEAM = 'fix-team'
const ORDER = ['Admin', 'PM', 'Coordinator', 'RegionalManager', 'Contractor', FIX_TEAM, 'Viewer']

/** The choice a role belongs to: its own name, or the fix team. */
export const choiceOf = (roleName) => (roleName in SPECIALITIES ? FIX_TEAM : roleName)
export const choiceName = (choice) => (choice === FIX_TEAM ? 'Fix team' : roleLabel(choice))
/** "Coordinator", or "Fix team, CPG Power". */
export const roleText = (roleName) => (roleName in SPECIALITIES ? `Fix team, ${SPECIALITIES[roleName]}` : roleLabel(roleName))

/** `[[choice, name]]` for the roles UEP has, in the order above. */
export function roleChoices(roles) {
  const choices = [...new Set(roles.map((r) => choiceOf(r.name)))]
  const place = (c) => (ORDER.includes(c) ? ORDER.indexOf(c) : ORDER.length)
  return choices.sort((a, b) => place(a) - place(b)).map((c) => [c, choiceName(c)])
}

/** The roles in list order, the specialities together. */
export const rolesInOrder = (roles) => roleChoices(roles).flatMap(([choice]) => roles.filter((r) => choiceOf(r.name) === choice)
  .sort((a, b) => Object.keys(SPECIALITIES).indexOf(a.name) - Object.keys(SPECIALITIES).indexOf(b.name)))
