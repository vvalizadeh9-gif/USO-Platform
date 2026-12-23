import { describe, expect, it } from 'vitest'
import { ALL } from '../kit/provinces'
import { MIN_PASSWORD, newPassword, strengthOf } from './newPassword'
import { accountChange, accountOf, personOf, stillNeeded, usernameFor, worksIn } from './personDraft'
import { choiceOf, roleChoices, rolesInOrder } from './roles'

const role = (id, name, scope) => ({ id, name, data_scope_type: scope })
const PM = role(1, 'PM', 'all')
const COORDINATOR = role(2, 'Coordinator', 'cra_regions')
const CONTRACTOR = role(3, 'Contractor', 'contractor')
const POWER = role(4, 'CpgPower', 'team_basket')
const CLEANUP = role(5, 'HuaweiCleanup', 'none')
const ROWS = [{ id: 7, name: 'تهران' }, { id: 8, name: 'یزد' }, { id: 9, name: 'فارس' }]
const typed = { first: ' Sina ', last: 'Ahmadi', email: '', phone: '', username: '', choice: 'Coordinator', roleId: 2, firm: null, places: ['Tehran', 'Yazd'], own: {} }
const needs = (p, r, more = {}) => stillNeeded({ p, role: r, username: 's.ahmadi', taken: [], password: newPassword(), isNew: true, ...more })

describe('the username', () => {
  it('is made from the name, with a number when it is taken', () => {
    expect(usernameFor('Sina', 'Ahmadi', [])).toBe('s.ahmadi')
    expect(usernameFor('Sina', 'Ahmadi', ['s.ahmadi', 's.ahmadi2'])).toBe('s.ahmadi3')
  })

  it('is left to the admin when the name is not in Latin letters', () => expect(usernameFor('سینا', 'احمدی', [])).toBe(''))
})

describe('what a new person still needs', () => {
  it('is nothing once every step is filled in', () => expect(Object.values(needs(typed, COORDINATOR)).flat()).toEqual([]))

  it('names what is missing in each step', () => {
    expect(needs({ ...typed, first: ' ', email: 'x@' }, COORDINATOR).details).toEqual(['first name', 'a correct email'])
    expect(needs({ ...typed, places: [] }, COORDINATOR).provinces).toEqual(['province'])
    expect(needs({ ...typed, places: [] }, PM).provinces).toEqual([])
    expect(needs(typed, CONTRACTOR).details).toEqual(['company'])
    expect(needs({ ...typed, choice: 'fix-team' }, undefined).details).toEqual(['speciality'])
    expect(needs(typed, COORDINATOR, { password: 'short' }).password).toEqual(['password'])
    expect(needs(typed, COORDINATOR, { taken: ['s.ahmadi'] }).details).toEqual(['another username'])
  })
})

describe('what the server is sent', () => {
  it('has the provinces only for a role that works in provinces', () => {
    expect(accountOf(typed, COORDINATOR, ROWS)).toMatchObject({ first_name: 'Sina', email: null, sees_all_provinces: false, province_ids: [7, 8], contractor_id: null })
    expect(accountOf(typed, PM, ROWS)).toMatchObject({ sees_all_provinces: true, province_ids: [] })
    expect(accountOf({ ...typed, firm: 4 }, CONTRACTOR, ROWS)).toMatchObject({ sees_all_provinces: false, province_ids: [], contractor_id: 4 })
  })

  it('leaves the place out of a change that does not touch it', () => {
    const before = accountOf(typed, COORDINATOR, ROWS)
    expect(accountChange(before, { ...before, phone: '1' })).toEqual({ first_name: 'Sina', family_name: 'Ahmadi', email: null, phone: '1' })
    expect(accountChange(before, { ...before, province_ids: [7] })).toMatchObject({ role_id: 2, province_ids: [7] })
  })
})

describe('an older PM who is held to some provinces', () => {
  const user = { first_name: 'Omid', family_name: 'S', username: 'o.s', role: PM, contractor_id: null, sees_all_provinces: false, provinces: [{ id: 7, name: 'تهران' }] }
  const p = personOf(user, choiceOf)

  it('shows those provinces and keeps them when something else is saved', () => {
    expect(worksIn(p, PM, [])).toEqual(['Tehran'])
    expect(accountOf(p, PM, ROWS)).toMatchObject({ sees_all_provinces: false, province_ids: [7] })
  })

  it('can be given all of Iran', () => expect(accountOf({ ...p, places: ALL }, PM, ROWS)).toMatchObject({ sees_all_provinces: true, province_ids: [] }))
})

describe('a contractor’s person', () => {
  it('works where the company does', () => {
    expect(worksIn({ ...typed, firm: 4 }, CONTRACTOR, [{ id: 4, sites: [{ province: 'Fars', sites: 2 }] }])).toEqual(['Fars'])
  })
})

describe('the roles', () => {
  it('are one choice for the fix teams, and a new role comes last', () => {
    const roles = [CLEANUP, role(6, 'CPO', 'all'), POWER, CONTRACTOR, PM]
    expect(roleChoices(roles).map(([key]) => key)).toEqual(['PM', 'Contractor', 'fix-team', 'CPO'])
    expect(rolesInOrder(roles).map((r) => r.name)).toEqual(['PM', 'Contractor', 'CpgPower', 'HuaweiCleanup', 'CPO'])
  })
})

describe('a generated password', () => {
  it('is long enough, has every kind of character, and none that look alike', () => {
    for (let i = 0; i < 50; i += 1) {
      const made = newPassword()
      expect(made.length).toBeGreaterThanOrEqual(MIN_PASSWORD)
      expect(strengthOf(made)).toBe(5)
      expect(made).not.toMatch(/[0O1lI]/)
    }
  })

  it('is not the same twice', () => expect(newPassword()).not.toBe(newPassword()))
  it('shows no strength while it is too short', () => expect(strengthOf('Ab1!')).toBe(0))
})
