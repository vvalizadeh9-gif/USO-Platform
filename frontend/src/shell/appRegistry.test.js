import { describe, expect, it } from 'vitest'
import { appCount, appGroupsFor as appGroupsForUser, appRoute, appsFor as appsForUser, locate, pageCount, queueCounts, queueLate } from './appRegistry'

import { glyphFor } from '../components/icons'
import { APPS } from './appRegistry'
import { userWithAccess } from '../test/seededAccess'

// UEP-25: navigation reads user.access; these tests name a role, so each gets
// the access that role has on day one (the seed fixture).
const appsFor = (role) => appsForUser(userWithAccess({ role: { name: role } }))
const appGroupsFor = (role) => appGroupsForUser(userWithAccess({ role: { name: role } }))

const ids = (apps) => apps.map((a) => a.id)

describe('app registry role filtering', () => {
  it('never shows a contractor PM-only apps or pages', () => {
    const apps = appsFor('Contractor')
    expect(ids(apps)).not.toContain('data')
    expect(ids(apps)).not.toContain('admin')
    const dt = apps.find((a) => a.id === 'drive-test')
    expect(dt.pages.map((p) => p.id)).toEqual(['hc-check', 'in-progress'])
  })

  it('lists the Monthly plan pages in tab order, next month first, staff-only past it', () => {
    const pm = appsFor('PM').find((a) => a.id === 'monthly-plan')
    expect(pm.pages.map((p) => p.label)).toEqual(['Next month', 'This month', 'History'])
    expect(pm.pages[0].queues).toEqual(['plans_approve', 'pip_answer', 'plan_submit'])
    const contractor = appsFor('Contractor').find((a) => a.id === 'monthly-plan')
    expect(contractor.pages.map((p) => p.id)).toEqual(['plans'])
    expect(locate(appsFor('PM'), '/monthly-plan', '').page.id).toBe('plans')
    expect(locate(appsFor('PM'), '/monthly-plan', '?tab=approvals').page.id).toBe('plans')
    expect(locate(appsFor('PM'), '/monthly-plan', '?tab=internal').page.id).toBe('plans')
    expect(locate(appsFor('PM'), '/monthly-plan', '?tab=run').page.id).toBe('run')
    expect(locate(appsFor('PM'), '/monthly-plan', '?tab=history').page.id).toBe('history')
  })

  it('gives Admin only the Admin app, which holds its Data page too', () => {
    expect(ids(appsFor('Admin'))).toEqual(['admin'])
  })

  it.each([
    ['/health-check', '', 'hc-assign'],
    ['/health-check', '?tab=assign', 'hc-assign'],
    ['/health-check', '?tab=checks', 'hc-checks'],
    ['/health-check', '?tab=remediation', 'remediation'],
    ['/health-check', '?tab=reroutes', 'remediation'],
    ['/drive-test', '', 'dt-assign'],
    ['/drive-test', '?tab=assign', 'dt-assign'],
    ['/drive-test', '?tab=tests', 'dt-tests'],
    ['/drive-test', '?tab=done', 'history'],
    ['/drive-test', '?tab=history', 'history'],
    ['/health-check', '?tab=history', 'history'],
  ])('lights the side bar item of each page and old address: %s%s → %s', (path, search, id) => {
    expect(locate(appsFor('Coordinator'), path, search).page.id).toBe(id)
  })

  it('locates the most specific page for a URL', () => {
    const { app, page } = locate(appsFor('PM'), '/drive-test', '?tab=tests')
    expect(app.id).toBe('drive-test')
    expect(page.id).toBe('dt-tests')
  })
})

describe('rail icons (UEP-51)', () => {
  it('gives every page of an app that lists its pages an icon the rail can draw', () => {
    const missing = APPS.filter((app) => app.pages.length > 1).flatMap((app) => app.pages.filter((p) => !p.icon || !glyphFor(p.icon)).map((p) => `${app.id}/${p.id}`))
    expect(missing).toEqual([])
  })
})

describe('counts come from the one /me/home response', () => {
  const home = {
    groups: [
      { tickets: [{ queue_key: 'dt_review', count: 4 }, { queue_key: 'hc_review', count: 2 }] },
      { tickets: [{ queue_key: 'ict_pending', count: 3 }] },
    ],
  }
  const counts = queueCounts(home)

  it('a rail count equals the queue row it sums', () => {
    const dt = appsFor('PM').find((a) => a.id === 'drive-test')
    expect(pageCount(dt.pages.find((p) => p.id === 'dt-tests'), counts)).toBe(4)
    expect(appCount(dt, counts)).toBe(6)
  })

  it('has no My work app', () => {
    expect(ids(appsFor('PM'))).not.toContain('my-work')
  })

  it('gives a category owner a Drive test rail of exactly the Fix queue', () => {
    const dt = appsFor('CpgPower').find((a) => a.id === 'drive-test')
    expect(dt.pages.map((p) => p.id)).toEqual(['fixes'])
    expect(appsFor('PM').find((a) => a.id === 'drive-test').pages.map((p) => p.id)).not.toContain('fixes')
  })

  it('keeps the Acceptance dashboard under Insights only (UEP-16)', () => {
    const apps = appsFor('PM')
    expect(locate(apps, '/reports/acceptance', '').app.id).toBe('insights')
    expect(locate(apps, '/reports/acceptance', '', 'acceptance').app.id).toBe('insights')
    const insights = apps.find((a) => a.id === 'insights')
    expect(insights.pages.map((p) => p.id)).toContain('acceptance-dashboard')
  })

  it('ignores a preferred app that does not hold the page', () => {
    expect(locate(appsFor('PM'), '/filing', '', 'insights').app.id).toBe('acceptance')
  })
})

// UEP-11 Part A: the Drive Test dashboard left the Drive test rail. It is
// still Insights › Dashboards, and the app opens on its first queue.
describe('Drive test rail without Dashboard', () => {
  it.each(['PM', 'Coordinator', 'Contractor', 'RegionalManager', 'Viewer', 'CpgPower'])(
    'has no Dashboard for %s',
    (role) => {
      // RM and Viewer had only Explorer here; with Explorer its own app the
      // Drive test app is not theirs at all.
      const dt = appsFor(role).find((a) => a.id === 'drive-test')
      expect((dt?.pages ?? []).map((p) => p.route)).not.toContain('/reports/drive-test')
    },
  )

  it.each([
    ['PM', '/health-check?tab=assign'],
    ['Coordinator', '/health-check?tab=assign'],
    ['Contractor', '/my-health-check'],
    ['CpgPower', '/my-fix-queue'],
  ])('opens the app for %s on its first remaining page', (role, route) => {
    const dt = appsFor(role).find((a) => a.id === 'drive-test')
    expect(appRoute(dt)).toBe(route)
    expect(appRoute(dt)).toBe(dt.pages[0].route)
  })

  it('still offers the dashboard under Insights › Dashboards, and the URL lands there', () => {
    const apps = appsFor('PM')
    const insights = apps.find((a) => a.id === 'insights')
    expect(insights.pages.find((p) => p.id === 'dashboards').route).toBe('/reports/drive-test')
    expect(locate(apps, '/reports/drive-test', '').app.id).toBe('insights')
    expect(locate(apps, '/reports/drive-test', '', 'drive-test').app.id).toBe('insights')
  })

  it('makes Explorer its own app, first in Reports, for every role the permission map offers it to', () => {
    for (const role of ['PM', 'Coordinator', 'Contractor', 'RegionalManager', 'Viewer', 'CpgPower']) {
      const apps = appsFor(role)
      const reports = apps.filter((a) => a.group === 'reports')
      expect(reports[0]).toMatchObject({ id: 'explorer', name: 'Explorer', icon: 'explorer' })
      expect(reports[0].pages).toEqual([expect.objectContaining({ label: 'Explorer', route: '/explorer' })])
      expect((apps.find((a) => a.id === 'drive-test')?.pages ?? []).map((p) => p.id)).not.toContain('explorer')
    }
    expect(ids(appsFor('Admin'))).not.toContain('explorer')
    expect(locate(appsFor('PM'), '/explorer/sites/7', '').app.id).toBe('explorer')
  })

  it('labels and orders the Insights rail', () => {
    const insights = appsFor('PM').find((a) => a.id === 'insights')
    expect(insights.pages.map((p) => p.label)).toEqual([
      'Drive test', 'Acceptance', 'Status', 'Map', 'Activity', 'Ranking', 'Lifecycle gaps', 'Contractors', 'Budget', 'PO calculation',
    ])
  })
})

// UEP-32: the Acceptance rail is ICT results, CRA results, ICT validation and
// CRA validation; basket teams get My basket only.
describe('Acceptance rail', () => {
  const pagesOf = (role) => appsFor(role).find((a) => a.id === 'acceptance')?.pages.map((p) => p.id)

  it.each(['PM', 'Coordinator'])('gives %s both filing and both validation pages', (role) => {
    expect(pagesOf(role)).toEqual(['ict-filing', 'cra-filing', 'ict-validation', 'cra-validation'])
  })

  it('gives a contractor both filing pages and no validation', () => {
    expect(pagesOf('Contractor')).toEqual(['ict-filing', 'cra-filing'])
  })

  it.each(['CpgPower', 'CpgPso', 'NwgPlanning'])('gives %s My basket only', (role) => {
    expect(pagesOf(role)).toEqual(['my-basket'])
  })

  it('puts Submissions in the Drive test app, after Tests, counted by submit_to_ict (UEP-21)', () => {
    const dt = appsFor('PM').find((a) => a.id === 'drive-test')
    const ids = dt.pages.map((p) => p.id)
    expect(ids.indexOf('submissions')).toBe(ids.indexOf('dt-tests') + 1)
    expect(dt.pages.find((p) => p.id === 'submissions')).toMatchObject({ section: 'Drive test', route: '/submissions', queues: ['submit_to_ict'], icon: 'submissions' })
    expect(locate(appsFor('PM'), '/submissions/batches/40', '').app.id).toBe('drive-test')
    expect(appsFor('Contractor').find((a) => a.id === 'drive-test').pages.map((p) => p.id)).not.toContain('submissions')
  })

  it('gives a Regional Manager no Acceptance app', () => {
    expect(pagesOf('RegionalManager')).toBeUndefined()
  })

  it.each(['PM', 'Coordinator', 'Contractor'])('opens on ICT results for %s and has no Dashboard or Letters', (role) => {
    const app = appsFor(role).find((a) => a.id === 'acceptance')
    expect(appRoute(app)).toBe('/filing/ict')
    expect(app.pages.map((p) => p.route)).not.toContain('/reports/acceptance')
    expect(app.pages.map((p) => p.id)).not.toContain('letters')
  })

  it('colours each validation tile by its authority and counts one queue each', () => {
    const app = appsFor('Coordinator').find((a) => a.id === 'acceptance')
    const ict = app.pages.find((p) => p.id === 'ict-validation')
    const cra = app.pages.find((p) => p.id === 'cra-validation')
    expect([ict.tile, cra.tile]).toEqual(['--uep-ict', '--uep-cra'])
    const counts = { ict_to_validate: 12, cra_to_validate: 5, acceptance_filing: 30, ict_pending: 99, cra_pending: 7 }
    expect(pageCount(ict, counts)).toBe(12)
    expect(pageCount(cra, counts)).toBe(5)
    expect(pageCount(app.pages.find((p) => p.id === 'ict-filing'), counts)).toBe(99)
    expect(pageCount(app.pages.find((p) => p.id === 'cra-filing'), counts)).toBe(7)
    expect(locate(appsFor('Coordinator'), '/filing/cra/letter', '').page.id).toBe('cra-filing')
    expect(locate(appsFor('Coordinator'), '/validation/cra', '').page.id).toBe('cra-validation')
  })

  it('reads rail-only tickets into the counts and the late figures', () => {
    const home = {
      groups: [{ tickets: [{ queue_key: 'ict_to_validate', count: 3, late: 1 }] }],
      rail_tickets: [{ queue_key: 'acceptance_filing', count: 8, late: 2 }],
    }
    expect(queueCounts(home)).toEqual({ ict_to_validate: 3, acceptance_filing: 8 })
    expect(queueLate(home)).toEqual({ ict_to_validate: 1, acceptance_filing: 2 })
  })
})

// UEP role access: what the launcher, Apps panel and rails offer each role.
describe('role access matrix in the registry', () => {
  const FIVE = ['NwgPlanning', 'ManagedService', 'HuaweiCleanup', 'CpgPower', 'CpgRolloutPM']
  const pagesBy = (role) => Object.fromEntries(appsFor(role).map((a) => [a.id, a.pages.map((p) => p.id)]))

  it('offers a Regional Manager exactly Explorer and the Insights pages of Roles performance', () => {
    expect(pagesBy('RegionalManager')).toEqual({ explorer: ['explorer'], insights: ['status', 'map', 'activity', 'gaps'] })
  })

  it.each(FIVE)('offers %s no Insights, Explorer, and only the Drive test pages it had', (role) => {
    // UEP-32: the team basket roles work My basket, not Filing.
    const filing = role === 'HuaweiCleanup' ? {} : { acceptance: ['my-basket'] }
    expect(pagesBy(role)).toEqual({ explorer: ['explorer'], 'drive-test': ['fixes'], ...filing })
    expect(appGroupsFor(role).map((g) => g.id)).not.toContain('insights')
  })

  // UEP-48: a flat Insights list.
  const STAFF = ['dashboards', 'acceptance-dashboard', 'status', 'map', 'activity', 'ranking']
  it.each([
    ['PM', [...STAFF, 'gaps', 'contractors', 'budget', 'po']],
    ['Viewer', [...STAFF, 'gaps', 'contractors']],
    ['Coordinator', [...STAFF, 'gaps', 'contractors']],
    ['Contractor', [...STAFF.filter((id) => id !== 'ranking'), 'gaps']],
  ])('gives %s the flat Insights list', (role, pages) => {
    expect(pagesBy(role).insights).toEqual(pages)
  })

  it('keeps the province owners out of Data, in People, and lists User activity for the PM', () => {
    expect(pagesBy('PM').data).not.toContain('province-owners')
    expect(pagesBy('PM').data).toContain('user-activity')
    expect(pagesBy('Viewer').data ?? []).not.toContain('user-activity')
    expect(pagesBy('Viewer').data ?? []).not.toContain('province-owners')
    expect(pagesBy('Coordinator').data ?? []).not.toContain('user-activity')
  })

  it('offers PO calculation to the PM and nobody else', () => {
    const others = [...FIVE, 'Admin', 'Viewer', 'Coordinator', 'Contractor', 'RegionalManager']
    expect(pagesBy('PM').insights).toContain('po')
    others.forEach((role) => expect(pagesBy(role).insights ?? [], role).not.toContain('po'))
  })

  it('gives the Viewer no settings pages', () => {
    expect(pagesBy('Viewer').data).toBeUndefined()
    expect(pagesBy('Viewer')['monthly-plan']).not.toContain('plans')
  })

  it('keeps Admin without Insights', () => {
    expect(pagesBy('Admin').insights).toBeUndefined()
  })
})
