import { GIVEN_ELSEWHERE } from '../access/apps'
import { ALL, englishName, idsOf } from '../kit/provinces'
import { MIN_PASSWORD } from './newPassword'
import { HAS_COMPANY, firmPlaces, isHeld, picksPlaces } from './usePeople'

const EMPTY = { first: '', last: '', email: '', phone: '', username: '', choice: '', roleId: null, firm: null, places: [], own: {} }

/** A person as the page edits them. */
export const personOf = (user, choiceOf, access) => ({
  first: user.first_name, last: user.family_name, email: user.email ?? '', phone: user.phone ?? '', username: user.username,
  choice: choiceOf(user.role.name), roleId: user.role.id, firm: user.contractor_id,
  places: user.sees_all_provinces ? ALL : user.provinces.map((p) => englishName(p.name)),
  held: isHeld(user), own: ownOf(access),
})
export const newPerson = (firm, contractorRole) => (firm && contractorRole
  ? { ...EMPTY, choice: contractorRole.name, roleId: contractorRole.id, firm } : EMPTY)

/** The tabs where someone differs from the role: `{ tab: level }`. */
export const ownOf = (access) => Object.fromEntries((access?.features ?? []).filter((f) => f.effective !== f.role_level && !GIVEN_ELSEWHERE.has(f.key)).map((f) => [f.key, f.effective]))

const isHeldIn = (p, role) => Boolean(p.held) && role.data_scope_type === 'all'
/** Where they work, as it follows from the role. */
export function worksIn(p, role, firms) {
  if (role?.data_scope_type === HAS_COMPANY) return firmPlaces(firms, p.firm)
  return !role || picksPlaces(role.data_scope_type, isHeldIn(p, role)) ? p.places : ALL
}

/** "s.ahmadi", with a number when it is taken. Only for names in Latin letters. */
export function usernameFor(first, last, taken) {
  const name = `${first.trim()[0] ?? ''}.${last.trim().replace(/\s+/g, '')}`.toLowerCase()
  if (!/^[a-z]\.[a-z'-]+$/.test(name)) return ''
  let n = 1
  while (taken.includes(n === 1 ? name : `${name}${n}`)) n += 1
  return n === 1 ? name : `${name}${n}`
}

const isMail = (text) => !text || /^\S+@\S+\.\S+$/.test(text)
const FIX_TEAM_WORD = 'speciality'

/** What each tab still needs, in words. */
export function stillNeeded({ p, role, username, taken, password, isNew }) {
  const scope = role?.data_scope_type
  return {
    details: [
      !p.first.trim() && 'first name', !p.last.trim() && 'last name', !isMail(p.email) && 'a correct email',
      !username && 'username', taken.includes(username) && 'another username',
      !p.choice && 'role', p.choice && !role && FIX_TEAM_WORD, scope === HAS_COMPANY && !p.firm && 'company',
    ].filter(Boolean),
    provinces: picksPlaces(scope) && p.places.length === 0 ? ['province'] : [],
    access: [],
    password: (isNew || password) && password.length < MIN_PASSWORD ? ['password'] : [],
  }
}

/** The fields the server takes; `rows` are GET /reference/provinces. */
export function accountOf(p, role, rows) {
  const scope = role.data_scope_type
  const chosen = picksPlaces(scope, isHeldIn(p, role))
  const everywhere = chosen ? p.places === ALL : scope !== HAS_COMPANY
  return {
    first_name: p.first.trim(), family_name: p.last.trim(), email: p.email.trim() || null, phone: p.phone.trim() || null,
    role_id: role.id, contractor_id: scope === HAS_COMPANY ? p.firm : null,
    sees_all_provinces: everywhere, province_ids: chosen && !everywhere ? idsOf(p.places, rows) : [],
  }
}
const PLACE_FIELDS = ['role_id', 'contractor_id', 'sees_all_provinces', 'province_ids']
/** Where they work is sent only when it changed: an old account may hold more
 * than its role shows. */
export function accountChange(before, after) {
  const moved = PLACE_FIELDS.some((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
  return moved ? after : Object.fromEntries(Object.entries(after).filter(([key]) => !PLACE_FIELDS.includes(key)))
}
