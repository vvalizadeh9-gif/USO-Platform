import { describe, expect, it } from 'vitest'
import matrix from '../../../lib/accessMatrix.json'
import { appsOf, changesOf, upTo } from './apps'
import { accessHistory } from './historyRows'

const feature = (key, app = 'Admin', levels = ['view', 'edit']) => ({ key, app, levels, label: key, description: '' })
const CATALOGUE = [...Object.keys(matrix.areas), ...Object.keys(matrix.features)].map((key) => feature(key))

describe('the apps', () => {
  it('are the seven of UEP, with every permission in one of them and under a name, but the one its own page gives', () => {
    const apps = appsOf(CATALOGUE)
    expect(apps.map((a) => a.name)).toEqual(['Explorer', 'Drive test', 'Acceptance', 'Monthly plan', 'Insights', 'Data', 'Admin'])
    const tabs = apps.flatMap((a) => a.tabs)
    expect(tabs.map((t) => t.key).sort()).toEqual(CATALOGUE.map((f) => f.key).filter((key) => key !== 'assign_all_provinces').sort())
    expect(tabs.filter((t) => t.name === t.key)).toEqual([])
  })

  it('list a permission this page does not know under its own app', () => {
    const [app] = appsOf([feature('new_page', 'Insights')])
    expect(app).toMatchObject({ id: 'insights', tabs: [{ key: 'new_page', name: 'new_page' }] })
  })
})

it('a tab gets the most it can give, up to the level asked for', () => {
  const page = { levels: ['view'] }
  expect(['none', 'view', 'edit'].map((level) => upTo(page, level))).toEqual(['none', 'view', 'view'])
})

it('only levels that differ are changes', () => {
  expect(changesOf({ a: 'view', b: 'edit' }, { a: 'view', b: 'none', c: 'none', d: 'view' })).toEqual({ b: 'none', d: 'view' })
})

describe('the history of access', () => {
  it('names a permission that is given on its own page', () => {
    const entry = { action: 'access.user_override_changed', after: { user: 'Sara', feature: 'assign_all_provinces', effective: 'edit' } }
    expect(accessHistory([{ ...feature('assign_all_provinces', 'Drive test'), label: 'Assign in all provinces' }])({ items: [{ id: 1, ...entry }] })[0].did)
      .toBe('changed Sara: Assign in all provinces from off to change')
  })

  const said = (entry) => accessHistory(CATALOGUE)({ items: [{ id: 1, who: 'Mina', created_at: '2026-12-01T08:00:00Z', ...entry }] })[0].did

  it('says which tab changed, from what to what', () => {
    expect(said({ action: 'access.role_grant_changed', before: { role: 'Viewer', grants: { insights_map: 'view', explorer: 'view' } }, after: { role: 'Viewer', grants: { explorer: 'view' } }, reason: 'x' }))
      .toBe('changed Viewer: Insights: Map from see to off')
  })

  it('gives the reason of a person’s own access', () => {
    expect(said({ action: 'access.user_override_changed', before: { user: 's.jafari', feature: 'explorer', effective: 'none' }, after: { user: 's.jafari', feature: 'explorer', effective: 'view' }, reason: 'Covers for a month' }))
      .toBe('changed s.jafari: Explorer: Sites and villages from off to see. Covers for a month')
  })
})
