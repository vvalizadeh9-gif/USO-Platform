import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can } from '../../../lib/access'
import { useReads } from '../../../lib/useReads'
import { ALL, englishName } from '../kit/provinces'

export const PEOPLE = { url: '/admin/users', params: { limit: 500 } }

/** Roles whose people get their provinces one by one; a contractor's come
 * from its company, and every other role works in all of Iran. */
const HAS_PROVINCES = ['provinces', 'cra_regions']
/** An older account may be held to some provinces though its role works in all
 * of Iran: it shows them, and can be given the rest. */
export const isHeld = (user) => user.role.data_scope_type === 'all' && !user.sees_all_provinces
export const picksPlaces = (scope, held = false) => held || HAS_PROVINCES.includes(scope)
export const HAS_COMPANY = 'contractor'

/** Where a person works: `ALL`, or English province names. */
export function placesOf(user, firms) {
  const scope = user.role.data_scope_type
  if (scope === HAS_COMPANY) return firmPlaces(firms, user.contractor_id)
  if (user.sees_all_provinces || !picksPlaces(scope, isHeld(user))) return ALL
  return user.provinces.map((p) => englishName(p.name))
}
export const firmPlaces = (firms, id) => (firms.find((f) => f.id === id)?.sites ?? []).map((s) => s.province)

/** Everyone, their roles and the companies, read together. */
export function usePeople() {
  const { user } = useAuth()
  const { data, error, reload } = useReads([
    PEOPLE,
    { url: '/reference/roles' },
    { url: can(user, F.CONTRACTORS) ? '/admin/contractors' : '/reference/contractors' },
  ])
  const [people, roles, firms] = data ?? []
  return { ready: Boolean(data), people, roles, firms, error, reload }
}
