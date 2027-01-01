// Route guards.
//
// These are convenience, not security — every endpoint re-checks the role
// server-side, and the backend audit proved that is where it counts. What they
// decide is whether someone lands on a screen they can use or one that 403s at
// them, and where "/" sends each kind of user.
//
// The category-owner case is the one worth guarding: those four roles can work
// exactly one screen, so sending them anywhere else is a dead end.
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Outlet } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The real pages pull in charts, animation and the API client. This is a test
// about routing, so they are replaced with markers naming where we landed.
vi.mock('./shell/AppShell', () => ({
  default: () => <Outlet />,
}))

const page = (name) => ({ default: () => <p data-testid="page">{name}</p> })
// The login marker also shows the query it was reached with, so a test can see
// which page travelled along to be returned to.
vi.mock('./pages/Login', async () => {
  const { useLocation } = await import('react-router-dom')
  function LoginMarker() {
    return (
      <p data-testid="page" data-search={useLocation().search}>
        login
      </p>
    )
  }
  return { default: LoginMarker }
})
vi.mock('./pages/drivetest/DriveTestPage', () => page('dt-dashboard'))
vi.mock('./pages/DriveTest', () => page('drive-test'))
vi.mock('./pages/HealthCheck', () => page('health-check'))
vi.mock('./pages/MyHealthCheck', () => page('my-health-check'))
vi.mock('./pages/MyDriveTests', () => page('my-drive-tests'))
vi.mock('./pages/MyFixQueue', () => page('my-fix-queue'))
// The Explorer markers also show the address they were reached at, so a
// redirect from the old All sites URLs can be checked end to end.
const located = async (name) => {
  const { useLocation } = await import('react-router-dom')
  function Marker() {
    const { pathname, search } = useLocation()
    return <p data-testid="page" data-at={pathname + search}>{name}</p>
  }
  return { default: Marker }
}
vi.mock('./pages/explorer/ExplorerFrame', async () => ({ default: (await vi.importActual('react-router-dom')).Outlet }))
vi.mock('./pages/explorer/ExplorerList', () => located('explorer'))
vi.mock('./pages/explorer/SiteRecord', () => located('site-record'))
vi.mock('./pages/Home', () => page('home'))
vi.mock('./pages/acceptance/ResultsPage', () => located('filing'))
vi.mock('./pages/acceptance/LetterPage', () => located('fill-by-letter'))
vi.mock('./pages/acceptance/BasketPage', () => located('my-basket'))
vi.mock('./pages/acceptance/ValidationPage', () => located('validation'))
vi.mock('./pages/monthlyplan/MonthlyPlan', () => page('monthly-plan'))
vi.mock('./pages/reports/AcceptanceDashboard', () => page('acceptance'))
vi.mock('./pages/rollout/RolloutToday.jsx', () => page('rollout'))
vi.mock('./pages/insights/status/StatusPage.jsx', () => located('status'))
vi.mock('./pages/insights/map/MapPage.jsx', () => located('map'))
vi.mock('./pages/insights/activity/ActivityPage.jsx', () => located('insights-activity'))
vi.mock('./pages/insights/ranking/RankingPage.jsx', () => located('ranking'))
vi.mock('./pages/admin/activity/ActivityPage.jsx', () => page('activity'))
vi.mock('./pages/reports/KpiMapping', () => page('province-owners'))
vi.mock('./pages/admin/AdminArea', async () => ({ default: (await vi.importActual('react-router-dom')).Outlet }))
vi.mock('./pages/admin/Today', () => page('admin'))
vi.mock('./pages/admin/People', () => located('people'))
vi.mock('./pages/admin/people/PersonPage', () => page('person'))
vi.mock('./pages/admin/Contractors', () => page('contractors'))
vi.mock('./pages/admin/Sla', () => page('sla'))
vi.mock('./pages/admin/ProblemCategories', () => page('problem-categories'))
vi.mock('./pages/admin/Reasons', () => page('reasons'))
vi.mock('./pages/admin/Data', () => page('data'))
vi.mock('./pages/admin/System', () => page('system'))
vi.mock('./pages/insights/gaps/GapsPage.jsx', () => page('gaps'))
vi.mock('./pages/drivetest/SiteList', () => page('dt-sites'))
// The standard no-access screen, which every refused route now shows.
vi.mock('./components/NoAccess', () => page('no-access'))
vi.mock('./pages/ChangePassword', () => page('change-password'))
vi.mock('./pages/admin/SignInPage', () => page('signin-settings'))

const mockAuth = vi.hoisted(() => ({ current: null }))
vi.mock('./context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess(mockAuth.current),
}))

const App = (await import('./App')).default

function signedInAs(roleName, { mustChangePassword = false } = {}) {
  mockAuth.current = {
    user: {
      username: 'someone',
      role: { name: roleName },
      must_change_password: mustChangePassword,
    },
    loading: false,
    isAdmin: roleName === 'Admin',
    mustChangePassword,
  }
}

async function landOn(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  return (await screen.findByTestId('page')).textContent
}

beforeEach(() => {
  mockAuth.current = { user: null, loading: false, isAdmin: false, mustChangePassword: false }
})

describe('signed out', () => {
  it('sends anything to the login screen', async () => {
    expect(await landOn('/explorer')).toBe('login')
  })

  it('carries the page along, so signing in comes back to it', async () => {
    await landOn('/my-work?village=12')
    expect(screen.getByTestId('page')).toHaveAttribute(
      'data-search',
      `?next=${encodeURIComponent('/my-work?village=12')}`,
    )
  })

  it('carries nothing for the home page', async () => {
    await landOn('/')
    expect(screen.getByTestId('page')).toHaveAttribute('data-search', '')
  })
})

describe('where "/" lands', () => {
  it('sends an admin to the admin console', async () => {
    signedInAs('Admin')
    expect(await landOn('/')).toBe('admin')
  })

  // it.each rather than a loop: each case gets its own render and its own
  // cleanup, so the second iteration is not querying a document that still
  // holds the first one's page.
  it.each(['Coordinator', 'PM', 'Contractor', 'CpgPower', 'CpgRolloutPM', 'ManagedService', 'NwgPlanning'])(
    'sends %s to Home, which counts whatever their role owes',
    async (role) => {
      signedInAs(role)
      expect(await landOn('/')).toBe('home')
    },
  )

  // Neither owns queues of their own.
  it('sends a Regional Manager to Home (its region variant)', async () => {
    signedInAs('RegionalManager')
    expect(await landOn('/')).toBe('home')
  })

  it('sends a Viewer to Rollout today', async () => {
    signedInAs('Viewer')
    expect(await landOn('/')).toBe('rollout')
  })
})

describe('the Home route', () => {
  // A Regional Manager lands on Home's region variant.
  it('opens Home for a Regional Manager who asks for it', async () => {
    signedInAs('RegionalManager')
    expect(await landOn('/home')).toBe('home')
  })

  it.each([
    ['Viewer', 'rollout'],
    ['Admin', 'admin'],
  ])('sends %s to their own landing instead of a Home they do not have', async (role, home) => {
    signedInAs(role)
    expect(await landOn('/home')).toBe(home)
  })

})

describe('the removed Action Center', () => {
  it.each(['/action-center', '/action-center?view=overdue', '/notifications'])(
    '%s redirects to Home',
    async (path) => {
      signedInAs('PM')
      expect(await landOn(path)).toBe('home')
    },
  )
})

describe('guarded routes', () => {
  it('keeps a non-owner out of the fix queue', async () => {
    signedInAs('Coordinator')
    expect(await landOn('/my-fix-queue')).toBe('no-access')
  })

  it('lets a category owner into the fix queue', async () => {
    signedInAs('NwgPlanning')
    expect(await landOn('/my-fix-queue')).toBe('my-fix-queue')
  })

  // The monthly plan is the one screen Admin is deliberately kept off. Not a
  // permission the interface invents -- deciding a contractor's monthly target
  // is an operational act, and Admin is a systems role (ARCHITECTURE.md).
  it.each(['Contractor', 'PM', 'Coordinator', 'Viewer'])(
    'lets %s onto the monthly plan',
    async (role) => {
      signedInAs(role)
      expect(await landOn('/monthly-plan')).toBe('monthly-plan')
    },
  )

  it('sends an admin away from the monthly plan', async () => {
    signedInAs('Admin')
    expect(await landOn('/monthly-plan')).toBe('no-access')
  })

  it('keeps a category owner off it too, as the server does', async () => {
    signedInAs('NwgPlanning')
    expect(await landOn('/monthly-plan')).toBe('no-access')
  })

  it('keeps a contractor out of the admin console', async () => {
    signedInAs('Contractor')
    expect(await landOn('/admin')).toBe('no-access')
  })

  it('lets a PM into the admin console, where the backend narrows what they see', async () => {
    signedInAs('PM')
    expect(await landOn('/admin')).toBe('admin')
  })

  // UEP-84: the Mojri list is brought in on the Data page. The page opens for
  // whoever reads data; the server decides who may bring a file in. UEP-113: a
  // coordinator reads What changed there.
  it.each(['PM', 'Admin', 'Coordinator'])('sends %s from the old Mojri address to Data', async (role) => {
    signedInAs(role)
    expect(await landOn('/mojri-tracker')).toBe('data')
  })

  it.each(['Contractor', 'RegionalManager'])('keeps %s off Data', async (role) => {
    signedInAs(role)
    expect(await landOn('/mojri-tracker')).toBe('no-access')
  })
})

// UEP-84: every address of the old Admin opens the page that took its place.
describe('old Admin addresses', () => {
  it.each([
    ['/admin?tab=overview', 'admin'],
    ['/admin?tab=validate', 'admin'],
    ['/admin?tab=categories', 'problem-categories'],
    ['/admin?tab=reasons', 'reasons'],
    ['/admin?tab=import', 'data'],
    ['/admin?tab=history', 'data'],
    ['/admin?tab=mojri', 'data'],
    ['/admin?tab=data-import', 'data'],
    ['/admin?tab=health', 'system'],
    ['/admin?tab=audit', 'system'],
    ['/admin?tab=action-sla', 'sla'],
    ['/admin?tab=unheard-of', 'admin'],
  ])('%s opens %s', async (address, name) => {
    signedInAs('Admin')
    expect(await landOn(address)).toBe(name)
  })

  it.each([
    ['/admin?tab=users', '/admin/people'],
    ['/admin?tab=users&search=s.finder', '/admin/people?search=s.finder'],
    ['/admin?tab=access', '/admin/people?view=access'],
    ['/admin?tab=provinces', '/admin/people?view=provinces'],
    ['/admin/provinces', '/admin/people?view=provinces'],
  ])('%s opens %s', async (address, at) => {
    signedInAs('Admin')
    expect(await landOn(address)).toBe('people')
    expect(screen.getByTestId('page').dataset.at).toBe(at)
  })
})

// UEP role access: the matrix in the central permission map (lib/access.js).
describe('role access matrix routes', () => {
  const FIVE = ['NwgPlanning', 'ManagedService', 'HuaweiCleanup', 'CpgPower', 'CpgRolloutPM']

  it.each([
    ['/reports/status', 'status'],
    ['/reports/map', 'map'],
    ['/reports/gaps', 'gaps'],
    ['/explorer', 'explorer'],
    ['/explorer/sites/7', 'site-record'],
  ])('lets a Regional Manager open %s', async (path, expected) => {
    signedInAs('RegionalManager')
    expect(await landOn(path)).toBe(expected)
  })

  it.each([
    '/reports/drive-test', '/reports/acceptance', '/drive-test/sites', '/my-work', '/filing',
    '/monthly-plan', '/drive-test', '/health-check', '/validation/ict', '/admin/province-owners',
    '/admin/activity',
  ])('shows a Regional Manager no access at %s', async (path) => {
    signedInAs('RegionalManager')
    expect(await landOn(path)).toBe('no-access')
  })

  it.each(FIVE)('sends %s to its work Home and opens Explorer', async (role) => {
    signedInAs(role)
    expect(await landOn('/')).toBe('home')
    cleanup()
    expect(await landOn('/explorer/sites/7')).toBe('site-record')
  })

  it.each(FIVE.flatMap((role) => [
    [role, '/reports/status'], [role, '/reports/gaps'], [role, '/reports/drive-test'],
    [role, '/reports/acceptance'],
  ]))('shows %s no access at %s', async (role, path) => {
    signedInAs(role)
    expect(await landOn(path)).toBe('no-access')
  })

  // UEP-32: the team basket roles work My basket, not ICT / CRA results;
  // Huawei cleanup has no basket.
  it.each(FIVE)('gives %s My basket only when it holds an acceptance basket', async (role) => {
    signedInAs(role)
    expect(await landOn('/filing')).toBe(role === 'HuaweiCleanup' ? 'no-access' : 'my-basket')
    cleanup()
    expect(await landOn('/filing/ict')).toBe('no-access')
  })

  it.each(['PM', 'Coordinator', 'Contractor'])('opens ICT results, CRA results and Fill by letter for %s', async (role) => {
    signedInAs(role)
    for (const [path, expected] of [['/filing/ict', 'filing'], ['/filing/cra', 'filing'], ['/filing/cra/letter', 'fill-by-letter']]) {
      cleanup()
      expect(await landOn(path)).toBe(expected)
    }
    cleanup()
    expect(await landOn('/acceptance/basket')).toBe('no-access')
  })

  // UEP-48: Acceptance baskets is gone; its address lands on Status.
  it('sends the old Acceptance baskets address to Status › Why not done', async () => {
    signedInAs('PM')
    expect(await landOn('/insights/acceptance-baskets')).toBe('status')
    expect(screen.getByTestId('page').dataset.at).toBe('/reports/status?tab=why')
  })

  it('opens Insights Activity for Admin', async () => {
    signedInAs('Admin')
    expect(await landOn('/reports/activity')).toBe('insights-activity')
  })

  it('opens User activity for the PM', async () => {
    signedInAs('PM')
    expect(await landOn('/admin/activity')).toBe('activity')
  })

  it.each(['PM', 'Viewer'])('opens Rollout today for %s', async (role) => {
    signedInAs(role)
    expect(await landOn('/rollout')).toBe('rollout')
  })

  it.each(['Coordinator', 'Contractor', 'RegionalManager'])('keeps %s out of Rollout today', async (role) => {
    signedInAs(role)
    expect(await landOn('/rollout')).toBe('no-access')
  })

  it.each(['Coordinator', 'Contractor'])('keeps %s out of User activity', async (role) => {
    signedInAs(role)
    expect(await landOn('/admin/activity')).toBe('no-access')
  })

  it('opens the province owners in People, for the PM only', async () => {
    signedInAs('PM')
    expect(await landOn('/admin/province-owners')).toBe('people')
    cleanup()
    signedInAs('Viewer')
    expect(await landOn('/admin/province-owners')).toBe('no-access')
  })

  it.each(['PM', 'Coordinator', 'Viewer', 'Contractor'])(
    'keeps %s on the dashboards, Status, Map and Lifecycle gaps, Ranking for staff, and out of Activity',
    async (role) => {
      signedInAs(role)
      for (const [path, expected] of [
        ['/reports/drive-test', 'dt-dashboard'], ['/reports/acceptance', 'acceptance'],
        ['/reports/status', 'status'], ['/reports/map', 'map'], ['/reports/activity', 'no-access'],
        ['/reports/ranking', role === 'Contractor' ? 'no-access' : 'ranking'], ['/reports/gaps', 'gaps'], ['/explorer', 'explorer'],
      ]) {
        cleanup()
        expect(await landOn(path)).toBe(expected)
      }
    },
  )
})

// UEP-48: every old Roles performance address lands on its new page, with
// its query.
describe('old Roles performance links', () => {
  it.each([
    ['/reports/kpi', '/reports/status'],
    ['/reports/kpi/status?scope=rm:Nobakht', '/reports/status?scope=rm%3ANobakht'],
    ['/reports/kpi/daybook', '/reports/activity'],
    ['/reports/daybook', '/reports/activity'],
    ['/reports/kpi/ranking?period=week', '/reports/ranking?period=week'],
    ['/reports/kpi/map', '/reports/map'],
    ['/reports/kpi/month?month=1405-05', '/reports/status?month=1405-05'],
    ['/reports/kpi/area?lens=rm&key=Nobakht&measure=dt', '/reports/status?measure=dt&scope=rm%3ANobakht&tab=national'],
  ])('sends %s to %s', async (from, to) => {
    signedInAs(to === '/reports/activity' ? 'Admin' : 'PM')
    await landOn(from)
    expect(screen.getByTestId('page').dataset.at).toBe(to)
  })

  it('sends the old mapping page to People', async () => {
    signedInAs('PM')
    expect(await landOn('/reports/kpi/mapping')).toBe('people')
  })
})

// The drive test used to be two tabs at the end of the Health Check row, and
// /drive-test used to be a bookmark alias for the dashboard. The work screen
// now owns the plain path; the dashboard keeps its own under Reports, with the
// drill-through a segment deeper.
describe('the drive test paths', () => {
  it.each([
    ['/drive-test', 'drive-test'],
    ['/reports/drive-test', 'dt-dashboard'],
  ])('%s opens the right screen', async (path, expected) => {
    signedInAs('Coordinator')
    expect(await landOn(path)).toBe(expected)
  })
})

describe('old paths people have bookmarked', () => {
  it.each([
    ['/acceptance', 'filing'],
    ['/my-acceptance', 'filing'],
  ])('%s still answers', async (path, expected) => {
    signedInAs('Coordinator')
    expect(await landOn(path)).toBe(expected)
  })

  it('sends an unknown path home rather than showing nothing', async () => {
    signedInAs('Coordinator')
    expect(await landOn('/no-such-page')).toBe('home')
  })
})

// UEP-16: Validation and Letters left My Work for their own pages.
describe('acceptance validation routes', () => {
  async function landAt(path) {
    await landOn(path)
    return screen.getByTestId('page').dataset.at
  }

  it.each([
    ['/my-work?tab=filled', '/validation/ict'],
    // UEP-32: old addresses land on ICT or CRA results, keeping the authority.
    ['/my-work?tab=all', '/filing/ict'],
    ['/my-work?authority=CRA&tab=not_filed', '/filing/cra'],
    ['/acceptance', '/filing/ict'],
    ['/filing', '/filing/ict'],
    ['/filing?authority=CRA', '/filing/cra'],
    ['/filing?authority=ICT&village=7', '/filing/ict?village=7'],
    ['/validation', '/validation/ict'],
    ['/validation/xyz', '/validation/ict'],
    ['/validation/cra', '/validation/cra'],
  ])('%s lands on %s', async (path, expected) => {
    signedInAs('Coordinator')
    expect(await landAt(path)).toBe(expected)
  })

  it.each(['Contractor', 'Viewer', 'RegionalManager'])('keeps %s out of validation', async (role) => {
    signedInAs(role)
    expect(await landOn('/validation/ict')).not.toBe('validation')
  })
})

describe('the My Work splat route', () => {
  // One splat rather than two paths is deliberate -- two Route entries
  // pointing at the same component are still two routes to React Router, so
  // selecting a village unmounted and remounted the workspace, silently
  // resetting the chosen bucket and the search box on every click.
  it.each(['/my-work', '/my-work/v/42'])('%s lands on Filing (UEP-22)', async (path) => {
    signedInAs('Contractor')
    expect(await landOn(path)).toBe('filing')
  })

  // React Router 7 changed how a relative `to` resolves inside a splat route
  // (the v7_relativeSplatPath flag in v6). MyWork is unaffected because it
  // navigates by absolute path; that was checked by reading it, not asserted
  // here — a test that regexes a component's source would pass happily the
  // moment someone refactored to navigate(someVariable).
})

// ---------------------------------------------------------------------------
// An account on a password an administrator issued
// ---------------------------------------------------------------------------
//
// The server refuses every endpoint but three for such an account. These
// guards are the interface agreeing with that: without them the person sees a
// permission error on each screen in turn, which reads as a fault rather than
// as an instruction.
describe('when a password reset is outstanding', () => {
  it('sends "/" straight to the change-password screen', async () => {
    signedInAs('Coordinator', { mustChangePassword: true })
    expect(await landOn('/')).toBe('change-password')
  })

  it('sends every other screen there too, whatever the role', async () => {
    for (const [role, path] of [
      ['Admin', '/admin'],
      ['Coordinator', '/explorer'],
      ['NwgPlanning', '/my-fix-queue'],
    ]) {
      signedInAs(role, { mustChangePassword: true })
      expect(await landOn(path), path).toBe('change-password')
      cleanup()
    }
  })

  it('lets them onto the change-password screen itself', async () => {
    // Or there is nowhere to go, and the redirect above is a loop.
    signedInAs('Coordinator', { mustChangePassword: true })
    expect(await landOn('/change-password')).toBe('change-password')
  })

  it('still sends a signed-out visitor to the login screen', async () => {
    expect(await landOn('/change-password')).toBe('login')
  })
})

describe('changing your password when nothing is forcing it', () => {
  it('is reachable by anyone signed in', async () => {
    signedInAs('Contractor')
    expect(await landOn('/change-password')).toBe('change-password')
  })

  it('does not divert anyone who does not owe a change', async () => {
    signedInAs('Coordinator')
    expect(await landOn('/explorer')).toBe('explorer')
  })
})

// UEP-11: All sites became Explorer. The old addresses still land.
describe('Explorer', () => {
  beforeEach(() => signedInAs('Coordinator'))

  it('opens the list and a site record', async () => {
    expect(await landOn('/explorer')).toBe('explorer')
    cleanup()
    expect(await landOn('/explorer/sites/42?village=V10232')).toBe('site-record')
  })

  it('sends /work-items to the list, keeping the query string', async () => {
    expect(await landOn('/work-items?q=W4318&stage=Assigned')).toBe('explorer')
    expect(screen.getByTestId('page')).toHaveAttribute('data-at', '/explorer?q=W4318&stage=Assigned')
  })

  it('sends /work-items/:id to the site record', async () => {
    expect(await landOn('/work-items/42')).toBe('site-record')
    expect(screen.getByTestId('page')).toHaveAttribute('data-at', '/explorer/sites/42')
  })

  it('still opens the Drive Test dashboard at its own address', async () => {
    expect(await landOn('/reports/drive-test')).toBe('dt-dashboard')
  })
})

describe('the sign-in page (UEP-26)', () => {
  it.each(['/forgot-password', '/request-access'])('%s opens the help panel on the sign-in page', async (path) => {
    expect(await landOn(path)).toBe('login')
    expect(screen.getByTestId('page')).toHaveAttribute('data-search', '?help=1')
  })

  it.each(['/privacy', '/terms', '/help'])('%s goes to sign in', async (path) => {
    expect(await landOn(path)).toBe('login')
    expect(screen.getByTestId('page')).toHaveAttribute('data-search', '')
  })

  it('opens Admin › Sign-in page for an Admin', async () => {
    signedInAs('Admin')
    expect(await landOn('/admin/sign-in-page')).toBe('signin-settings')
  })

  it.each(['PM', 'Viewer', 'Coordinator', 'Contractor'])('shows %s the no-access screen there', async (role) => {
    signedInAs(role)
    expect(await landOn('/admin/sign-in-page')).toBe('no-access')
  })
})
