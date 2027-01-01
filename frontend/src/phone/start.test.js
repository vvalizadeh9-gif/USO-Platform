import { describe, expect, it } from 'vitest'
import { seededAccess } from '../test/seededAccess'
import { phoneHomeFor, reportsFor, tabsFor } from './start'
import { PHONE, phoneOs } from './phoneOs'

const person = (role) => ({ role: { name: role }, access: seededAccess(role) })
const REPAIR = ['CpgPso', 'NwgPlanning', 'ManagedService', 'HuaweiCleanup', 'CpgPower', 'CpgRolloutPM']
const reports = (role) => reportsFor(person(role)).map((page) => page.id)

describe('where a phone starts', () => {
  it.each([
    ['PM', '/home', ['home', 'explorer', 'insights']],
    ['Coordinator', '/home', ['home', 'explorer', 'insights']],
    ['Contractor', '/home', ['home', 'explorer', 'insights']],
    ['RegionalManager', '/home', ['home', 'explorer', 'insights']],
    ['Viewer', '/rollout', ['home', 'explorer', 'insights']],
    ...REPAIR.map((role) => [role, '/home', ['home', 'explorer']]),
  ])('%s starts at %s', (role, home, tabs) => {
    expect(phoneHomeFor(person(role))).toBe(home)
    expect(tabsFor(person(role)).map((tab) => tab.id)).toEqual(tabs)
  })

  it('takes Admin to Insights, which has Activity', () => {
    expect(reports('Admin')).toEqual(['activity'])
    expect(phoneHomeFor(person('Admin'))).toBe('/insights')
  })

  it('takes the first tab when somebody’s start page is a work page', () => {
    const user = person('PM')
    user.access = { ...user.access, landing: '/submissions' }
    expect(phoneHomeFor(user)).toBe('/explorer')
  })
})

describe('the reports of each role', () => {
  it('gives the PM all but Activity, which is for Admin', () => {
    expect(reports('PM')).toEqual(['dashboards', 'acceptance-dashboard', 'status', 'map', 'ranking', 'gaps', 'budget'])
  })
  it('follows the access of the computer', () => {
    expect(reports('RegionalManager')).not.toContain('dashboards')
    expect(reports('Contractor')).not.toContain('budget')
    REPAIR.forEach((role) => expect(reports(role)).toEqual([]))
  })
})

describe('which phone it is', () => {
  it.each([
    ['ios', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }],
    ['ios', { userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 }],
    ['android', { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)' }],
    ['android', { userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 }],
  ])('%s', (os, nav) => expect(phoneOs(nav)).toBe(os))

  it('is a phone below 768px, and on its side', () => {
    expect(PHONE).toBe('(max-width: 767px), (max-height: 480px) and (pointer: coarse)')
  })
})
