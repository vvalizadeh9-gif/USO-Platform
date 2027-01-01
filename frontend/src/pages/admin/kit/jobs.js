import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, meets } from '../../../lib/access'

/** What can be done in Admin: by the new words and by the old page names. */
const JOBS = [
  { name: 'Add a person', also: 'new user account create password', to: '/admin/people/new', need: [F.USERS, 'edit'] },
  { name: 'Choose which contractors are shown', also: 'hide show add contractor company', to: '/admin/contractors', need: F.CONTRACTORS },
  { name: 'Change what a role can do', also: 'access roles permissions matrix users', to: '/admin/people?view=access', need: F.ACCESS },
  { name: 'Give a province to a coordinator', also: 'hand over region province assignments map', to: '/admin/people?view=provinces', need: F.PROVINCE_ASSIGNMENTS },
  { name: 'Change an SLA', also: 'sla policies days limits', to: '/admin/sla', need: F.SLA_POLICIES },
  { name: 'Problem categories', also: 'problems repair fix', to: '/admin/problem-categories', need: F.PROBLEM_CATEGORIES },
  { name: 'Reasons', also: 'rejection return send back', to: '/admin/reasons', need: F.REASONS },
  { name: 'Import a file', also: 'cpm import data import mojri upload', to: '/admin/data', need: { any: [[F.CPM_IMPORT, 'edit'], [F.DATA_IMPORT, 'edit'], [F.MOJRI_UPLOAD, 'edit']] } },
  { name: 'Get a template', also: 'templates empty excel mojri', to: '/admin/data', need: { any: [[F.DATA_IMPORT, 'edit'], F.MOJRI_TEMPLATE] } },
  { name: 'Erase CPM data', also: 'delete wipe', to: '/admin/system?erase=cpm', need: [F.CPM_IMPORT, 'edit'] },
  { name: 'Erase all data', also: 'delete wipe everything', to: '/admin/system?erase=all', need: [F.CPM_IMPORT, 'edit'] },
  { name: 'Sign-in page', also: 'notice message support contact', to: '/admin/sign-in-page', need: F.SIGNIN_SETTINGS },
  { name: 'See the history', also: 'audit log', to: '/admin/system?view=history', need: F.AUDIT_LOG },
  { name: 'User activity', also: 'who used uep', to: '/admin/activity', need: F.USER_ACTIVITY },
  { name: 'Download a copy of UEP', also: 'backup export all data file database restore put back', to: '/admin/system?view=backup', need: [F.BACKUP_FILES, 'edit'] },
  { name: 'See if UEP is healthy', also: 'system health backup', to: '/admin/system', need: F.SYSTEM_HEALTH },
]

/** Admin's jobs this person may do, for the page's search (UEP-84, UEP-91). */
export function useAdminJobs() {
  const navigate = useNavigate()
  const { user } = useAuth()
  return useMemo(() => ({
    label: 'Do in Admin',
    items: JOBS.filter((job) => meets(user, job.need)).map(({ name, also, to }) => ({ key: `job:${name}`, label: name, words: also, onPick: () => navigate(to) })),
  }), [user, navigate])
}
