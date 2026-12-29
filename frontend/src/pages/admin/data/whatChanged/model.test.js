import { expect, it } from 'vitest'
import { changes, comparisons } from '../../../../../e2e/cpmComparisons'
import { changeName, filterChanges, filterName, groupPlaces, sortPlaces, totalRow, typeName, valuesOf } from './model'

const codes = (rows) => rows.map((c) => c.village_code ?? c.site_code)
const [newest] = comparisons

it('the total row is the sum of the types, and every row adds up', () => {
  const all = totalRow(newest.sites)
  expect(all).toMatchObject({ before: 4366, added: 3, removed: 1, moved_in: 1, moved_out: 1, now: 4368 })
  for (const r of [all, ...newest.sites, ...newest.villages]) expect(r.before + r.added - r.removed + r.moved_in - r.moved_out).toBe(r.now)
})

it('a number of the totals finds its rows', () => {
  expect(codes(filterChanges(changes, { entity: 'site', kind: 'added', type: 'New Site' }))).toEqual(['KR0201', 'YZ0202'])
  expect(codes(filterChanges(changes, { entity: 'site', kind: 'value', field: 'stage' }))).toEqual(['KR0101'])
  // A changed type belongs to the type it was and the type it is.
  for (const type of ['هدف', 'اقماری']) expect(codes(filterChanges(changes, { entity: 'village', kind: 'type', type }))).toEqual(['1203400139'])
})

it('finds a place by its ID, its name or its type', () => {
  expect(codes(filterChanges(changes, { entity: 'site', find: ' kr0099 ' }))).toEqual(['KR0099'])
  expect(codes(filterChanges(changes, { entity: 'village', find: 'گلزار' }))).toEqual(['1203400138'])
  expect(filterChanges(changes, { entity: 'village', find: 'target' })).toHaveLength(4)
})

it('one row for a place, with everything that changed on it', () => {
  const both = [changes[0], { ...changes[0], id: 99, kind: 'value', field: 'power' }, changes[1]]
  const places = groupPlaces(both)
  expect(places.map((p) => p.changes.length)).toEqual([2, 1])
  expect(sortPlaces(places, (p) => p.site_code, -1).map((p) => p.place.site_code)).toEqual(['YZ0202', 'KR0201'])
})

it('says a change in words', () => {
  expect(changeName(changes[3])).toBe('Type')
  expect(valuesOf(changes[3])).toEqual(['No site ID yet', 'New Site'])
  expect(valuesOf({ kind: 'value', old: null, new: '' })).toEqual(['Empty', 'Empty'])
  expect(typeName('هدف (Verbally)')).toBe('Target, verbal')
  expect(filterName({ kind: 'added', type: 'New Site' })).toBe('Added, New Site')
})
