import { Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { TODAY_NEED } from './shell/adminToday'
import { DATA_NEED, PEOPLE_NEED, SYSTEM_NEED } from './shell/appRegistry'
import AppShell from './shell/AppShell'
import { HomeDataProvider } from './shell/HomeData'
import { useAuth } from './context/AuthContext'
import { Loading } from './components/ui'
import { lazyPage } from './lib/lazyPage'
import { warmPages } from './lib/warmPages'
import { bothPages, computerPage } from './phone/routes'
import { usePhone } from './phone/phoneOs'
import { phoneHomeFor, reportsFor } from './phone/start'
import { loginPathFor } from './lib/returnTo'
import { AREA, FEATURE as F, can, meets } from './lib/access'
import { HOME_ROLES, canCompare, canOpenMonthlyPlan, homeFor } from './lib/roles'
import { legacyKpiTarget } from './pages/insights/shared/model'
import Login from './pages/Login'

// Route pages are code-split so the initial load only ships the shell +
// current page. Each page's JS (and its heavy deps like charts) is fetched on
// demand, making first paint and navigation noticeably faster. A phone gets
// its own page for what it shows, and "Open this on the computer" for work
// (UEP-93, phone/routes.js).
const PhoneShell = lazyPage(() => import('./phone/PhoneShell'))
const NoAccess = bothPages(() => import('./components/NoAccess'), () => import('./phone/NoAccess'))
const PhoneInsights = lazyPage(() => import('./phone/insights/InsightsStart'))
const DriveTestProject = bothPages(() => import('./pages/drivetest/DriveTestPage'), () => import('./phone/insights/drivetest/DriveTestReport'))
const DriveTestSiteList = bothPages(() => import('./pages/drivetest/SiteList'), () => import('./phone/insights/drivetest/DriveTestSites'))
const DriveTest = computerPage(() => import('./pages/DriveTest'))
const HealthCheck = computerPage(() => import('./pages/HealthCheck'))
const MyHealthCheck = computerPage(() => import('./pages/MyHealthCheck'))
const MyDriveTests = computerPage(() => import('./pages/MyDriveTests'))
const MyFixQueue = computerPage(() => import('./pages/MyFixQueue'))
const ExplorerFrame = bothPages(() => import('./pages/explorer/ExplorerFrame'), () => import('./phone/explorer/ExplorerFrame'))
const ExplorerList = bothPages(() => import('./pages/explorer/ExplorerList'), () => import('./phone/explorer/ExplorerPage'))
const SiteRecord = bothPages(() => import('./pages/explorer/SiteRecord'), () => import('./phone/explorer/SitePage'))
const Home = bothPages(() => import('./pages/Home'), () => import('./phone/home/HomePage'))
const ResultsPage = computerPage(() => import('./pages/acceptance/ResultsPage'))
const LetterPage = computerPage(() => import('./pages/acceptance/LetterPage'))
const BasketPage = computerPage(() => import('./pages/acceptance/BasketPage'))
const ValidationPage = computerPage(() => import('./pages/acceptance/ValidationPage'))
const MonthlyPlan = computerPage(() => import('./pages/monthlyplan/MonthlyPlan'))
const AcceptanceDashboard = bothPages(() => import('./pages/reports/AcceptanceDashboard'), () => import('./phone/insights/acceptance/AcceptanceReport'))
const RolloutToday = bothPages(() => import('./pages/rollout/RolloutToday.jsx'), () => import('./phone/home/RolloutPage'))
const StatusPage = bothPages(() => import('./pages/insights/status/StatusPage.jsx'), () => import('./phone/insights/status/StatusReport'))
const MapPage = bothPages(() => import('./pages/insights/map/MapPage.jsx'), () => import('./phone/insights/map/MapReport'))
const PoPage = lazyPage(() => import('./pages/po/PoPage.jsx'))
const BudgetPage = bothPages(() => import('./pages/budget/BudgetPage.jsx'), () => import('./phone/insights/budget/BudgetReport'))
const ContractorsPage = computerPage(() => import('./pages/insights/contractors/ContractorsPage.jsx'))
const InsightsActivity = bothPages(() => import('./pages/insights/activity/ActivityPage.jsx'), () => import('./phone/insights/activity/ActivityReport'))
const RankingPage = bothPages(() => import('./pages/insights/ranking/RankingPage.jsx'), () => import('./phone/insights/ranking/RankingReport'))
const ActivityPage = computerPage(() => import('./pages/admin/activity/ActivityPage.jsx'))
const LifecycleGaps = bothPages(() => import('./pages/insights/gaps/GapsPage.jsx'), () => import('./phone/insights/gaps/GapsReport'))
const Submissions = computerPage(() => import('./pages/SubmissionsRoute'))
const AdminArea = computerPage(() => import('./pages/admin/AdminArea'))
const AdminToday = lazyPage(() => import('./pages/admin/Today'))
const People = lazyPage(() => import('./pages/admin/People'))
const PersonPage = lazyPage(() => import('./pages/admin/people/PersonPage'))
const Contractors = lazyPage(() => import('./pages/admin/Contractors'))
const Sla = lazyPage(() => import('./pages/admin/Sla'))
const ProblemCategories = lazyPage(() => import('./pages/admin/ProblemCategories'))
const Reasons = lazyPage(() => import('./pages/admin/Reasons'))
const Data = lazyPage(() => import('./pages/admin/Data'))
const SignInPage = lazyPage(() => import('./pages/admin/SignInPage'))
const System = lazyPage(() => import('./pages/admin/System'))
const ChangePassword = lazyPage(() => import('./pages/ChangePassword'))

/** The pages of the daily work, fetched while Home is read (UEP-130). */
const DAILY_PAGES = [
  [F.MY_FIX_QUEUE, MyFixQueue], [F.MY_HEALTH_CHECK, MyHealthCheck], [F.MY_DRIVE_TESTS, MyDriveTests], [F.HC_ASSIGN, HealthCheck], [F.DT_ASSIGNMENT, DriveTest],
  [F.ICT_RESULTS, ResultsPage], [F.INSIGHTS_DRIVE_TEST, DriveTestProject], [F.INSIGHTS_ACCEPTANCE, AcceptanceDashboard], [F.EXPLORER, ExplorerList],
]

// UEP-32: ICT results and CRA results are /filing/ict and /filing/cra; a basket
// team's old Filing is /acceptance/basket. My Work's old addresses and
// /filing?authority= land on the right one; a validation bookmark (tab=filled)
// still lands on ICT validation.
function filingTarget(search, user) {
  const params = new URLSearchParams(search)
  if (params.get('tab') === 'filled') return '/validation/ict'
  const cra = (params.get('authority') || '').toUpperCase() === 'CRA' || !can(user, F.ICT_RESULTS)
  const page = cra && can(user, F.CRA_RESULTS) ? '/filing/cra' : '/filing/ict'
  // Baskets and Home links name a village; it stays selected.
  const village = params.get('village') ? `?village=${encodeURIComponent(params.get('village'))}` : ''
  if (can(user, F.MY_BASKET)) return `/acceptance/basket${search}`
  // UEP-40: Home's "Returned" row: the returned villages (ICT first; the page
  // moves on to CRA when ICT has none).
  if (params.get('tab') === 'returned') {
    return `${page}?bucket=returned`
  }
  return `${page}${village}`
}

function FilingRedirect() {
  const { search } = useLocation()
  const { user } = useAuth()
  return <Navigate to={filingTarget(search, user)} replace />
}

const FILING_AUTHORITIES = { ict: 'ICT', cra: 'CRA' }
const RESULTS = { ICT: F.ICT_RESULTS, CRA: F.CRA_RESULTS }
const VALIDATION = { ICT: F.ICT_VALIDATION, CRA: F.CRA_VALIDATION }

/** /filing/ict, /filing/cra and their Fill by letter; keyed by authority. */
function FilingRoute({ letter = false }) {
  const { authority } = useParams()
  const name = FILING_AUTHORITIES[String(authority || '')]
  if (!name) return <Navigate to="/filing/ict" replace />
  return (
    <Protected need={letter ? [RESULTS[name], 'edit'] : RESULTS[name]}>
      {letter ? <LetterPage key={name} authority={name} /> : <ResultsPage key={name} authority={name} />}
    </Protected>
  )
}

const VALIDATION_AUTHORITIES = { ict: 'ICT', cra: 'CRA' }

/** /validation/ict or /validation/cra; anything else lands on ICT. Keyed by
 * authority, so switching pages starts the page over. */
function ValidationRoute() {
  const { authority } = useParams()
  const name = VALIDATION_AUTHORITIES[String(authority || '').toLowerCase()]
  if (!name || authority !== authority.toLowerCase()) return <Navigate to="/validation/ict" replace />
  return <Protected need={VALIDATION[name]}><ValidationPage key={name} authority={name} /></Protected>
}

// Admin was one page of tabs before UEP-84: an old link opens the page that
// holds what the tab did.
const ADMIN_TABS = {
  overview: '/admin', validate: '/admin', users: '/admin/people', access: '/admin/people?view=access',
  provinces: '/admin/people?view=provinces', categories: '/admin/problem-categories', reasons: '/admin/reasons',
  import: '/admin/data', history: '/admin/data', mojri: '/admin/data', 'data-import': '/admin/data',
  health: '/admin/system', audit: '/admin/system', 'action-sla': '/admin/sla',
}
function AdminRoute() {
  const [params] = useSearchParams()
  const page = ADMIN_TABS[params.get('tab')]
  const search = params.get('search')
  if (page) return <Navigate to={page === '/admin/people' && search ? `${page}?${new URLSearchParams({ search })}` : page} replace />
  return <Protected need={TODAY_NEED}><AdminToday /></Protected>
}

// The one screen an account on an administrator-issued password may use. The
// server refuses every other endpoint with a 403, so routing here is the
// interface agreeing with the server rather than deciding anything itself.
const CHANGE_PASSWORD_PATH = '/change-password'

// Someone without a route's feature sees the standard no-access screen rather
// than being bounced to "/": a silent redirect reads as a broken link. `need`
// names the feature (lib/access.js `meets`): 'explorer', ['mojri_upload', 'edit'],
// { any: [...] } or a function of the user. Read from GET /me/access, so a
// tick in Admin › Access opens or closes the page without a deploy.
/** Rollout today reads the numbers every one of these pages reads. */
const KPI_PAGE = { any: [F.INSIGHTS_STATUS, F.INSIGHTS_MAP, F.INSIGHTS_RANKING] }

/** UEP-48: an old /reports/kpi/<tab> link, query kept, to its new page. */
function LegacyKpiRedirect({ page }) {
  const { tab } = useParams()
  const { search } = useLocation()
  return <Navigate to={legacyKpiTarget(page ?? tab, search)} replace />
}

function Protected({ children, need }) {
  const { user, loading, mustChangePassword } = useAuth()
  const location = useLocation()

  if (loading) return <Loading />
  // The page travels with them, so signing in brings them back to it.
  if (!user) return <Navigate to={loginPathFor(location)} replace />

  // Decided by the path rather than by a prop, because most routes below are
  // not individually wrapped -- they sit inside the layout's guard. A prop
  // would only cover the handful that are, and every other screen would slip
  // through to a platform that answers 403 to everything it does.
  //
  // Checked before the role guards, so someone who owes a password change
  // lands on the screen that says so rather than on a "you do not have
  // permission" bounce that tells them nothing about what to do next.
  if (mustChangePassword && location.pathname !== CHANGE_PASSWORD_PATH) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace />
  }

  if (need && !meets(user, need)) return <NoAccess />
  return children
}

// Signing in sets the user, which re-renders this route before the form's own
// redirect runs -- so the signed-in branch must honour ?next= itself, or
// everyone sent here from a page would land on Home instead of back on it.
// All sites became Explorer (UEP-11). Old links and bookmarks still land:
// the list keeps its query string, a site opens its record page.
function WorkItemsRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/explorer${search}`} replace />
}

function WorkItemRedirect() {
  const { id } = useParams()
  return <Navigate to={`/explorer/sites/${encodeURIComponent(id)}`} replace />
}

// Home is each role's own start page, not an area to refuse: the launcher
// offers it to everyone, and a role without UEP Home (Viewer, Admin) is taken
// to its own start page instead.
function HomeRoute() {
  const { user } = useAuth()
  const roleName = user?.role?.name
  if (!HOME_ROLES.includes(roleName)) return <StartPage />
  return <Home />
}

/** Where each role lands: homeFor in lib/roles.js, and phoneHomeFor on a phone. */
function StartPage() {
  const { user } = useAuth()
  const isOnPhone = usePhone()
  return <Navigate to={isOnPhone ? phoneHomeFor(user) : homeFor(user)} replace />
}

/** The frame around every signed-in page. */
function Shell() {
  const { user } = useAuth()
  const isOnPhone = usePhone()
  useEffect(() => (isOnPhone ? undefined : warmPages(DAILY_PAGES.filter(([need]) => meets(user, need)).map(([, page]) => page.warm))), [user, isOnPhone])
  return isOnPhone ? <PhoneShell /> : <AppShell />
}

/** The phone's list of reports; the computer has them in its side bar. */
function InsightsRoute() {
  const { user } = useAuth()
  const isOnPhone = usePhone()
  if (!isOnPhone) return <StartPage />
  return <Protected need={() => reportsFor(user).length > 0}><PhoneInsights /></Protected>
}

// After a successful sign-in the page shows its "Opening Home" curtain and
// navigates itself a moment later; until then this route must not
// redirect on the user appearing, or the curtain would never be seen.
function LoginRoute() {
  const { user } = useAuth()
  const [arriving, setArriving] = useState(false)
  if (user && !arriving) return <Navigate to="/" replace />
  return <Login onArriving={setArriving} />
}

// Old sign-in links (UEP-26): help now lives in a panel inside the card, and
// the legal pages are gone until their texts exist.
const HELP_REDIRECTS = ['/forgot-password', '/request-access']
const SIGN_IN_REDIRECTS = ['/privacy', '/terms', '/help']

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        {HELP_REDIRECTS.map((path) => (
          <Route key={path} path={path} element={<Navigate to="/login?help=1" replace />} />
        ))}
        {SIGN_IN_REDIRECTS.map((path) => (
          <Route key={path} path={path} element={<Navigate to="/login" replace />} />
        ))}
        {/* Reachable by anyone signed in, including an account that can reach
            nothing else -- see Protected above and app/core/deps.py. In the
            sign-in frame, outside the app shell (UEP-26). */}
        <Route path={CHANGE_PASSWORD_PATH} element={<Protected><ChangePassword /></Protected>} />
        <Route
          element={
            <Protected>
              <HomeDataProvider>
                <Shell />
              </HomeDataProvider>
            </Protected>
          }
        >
          {/* UEP Home: the landing page, inside the shell with no rail. The
              board's roles and Regional Managers (each on their own variant,
              see pages/Home.jsx); the rest land elsewhere. */}
          <Route path="/home" element={<HomeRoute />} />
          <Route path="/" element={<StartPage />} />
          <Route path="/insights" element={<InsightsRoute />} />
          <Route path="/reports/drive-test" element={<Protected need={F.INSIGHTS_DRIVE_TEST}><DriveTestProject /></Protected>} />
          <Route path="/reports/acceptance" element={<Protected need={F.INSIGHTS_ACCEPTANCE}><AcceptanceDashboard /></Protected>} />
          {/* Insights (UEP-48): a flat list of pages. Admin is refused every
              KPI endpoint, so these are closed to it here as well. Acceptance baskets is gone; its address
              lands on Status. */}
          <Route path="/insights/acceptance-baskets" element={<Navigate to="/reports/status?tab=why" replace />} />
          {/* UEP-55: Viewer's landing; PM may open it too. */}
          <Route
            path="/rollout"
            element={<Protected need={{ all: [KPI_PAGE, canCompare] }}><RolloutToday /></Protected>}
          />
          <Route path="/reports/status" element={<Protected need={F.INSIGHTS_STATUS}><StatusPage /></Protected>} />
          <Route path="/reports/contractors" element={<Protected need={F.INSIGHTS_CONTRACTORS}><ContractorsPage /></Protected>} />
          <Route path="/po" element={<Protected need={F.PO_CALCULATION}><PoPage /></Protected>} />
          <Route path="/reports/budget" element={<Protected need={F.INSIGHTS_BUDGET}><BudgetPage /></Protected>} />
          <Route path="/reports/map" element={<Protected need={F.INSIGHTS_MAP}><MapPage /></Protected>} />
          <Route path="/reports/activity" element={<Protected need={F.INSIGHTS_ACTIVITY}><InsightsActivity /></Protected>} />
          <Route path="/reports/daybook" element={<LegacyKpiRedirect page="daybook" />} />
          <Route path="/reports/ranking" element={<Protected need={F.INSIGHTS_RANKING}><RankingPage /></Protected>} />
          {/* Every old Roles performance address (/reports/kpi/<tab>, query
              kept) lands on its new page; /reports/kpi/mapping moved to
              Data › Province owners. */}
          <Route path="/reports/kpi" element={<LegacyKpiRedirect />} />
          <Route path="/reports/kpi/:tab" element={<LegacyKpiRedirect />} />
          {/* Gap & Performance reads the same numbers under the same scope
              rule as KPI & Performance -- Admin is refused every endpoint
              behind it, and a non-PM is confined by the server to its own
              scope -- so it is closed to the same roles here. */}
          <Route
            path="/reports/gaps"
            element={
              <Protected need={AREA.LIFECYCLE_GAPS}>
                <LifecycleGaps />
              </Protected>
            }
          />
          {/* The name the page goes by in the design documents. */}
          <Route path="/reports/lifecycle-gaps" element={<Navigate to="/reports/gaps" replace />} />
          {/* Data › Province owners (UEP-48; was Insights › Exports). */}
          <Route path="/admin/province-owners" element={<Protected need={F.KPI_MAPPING}><Navigate to="/admin/people?view=provinces&by=managers" replace /></Protected>} />
          {/* The Acceptance dashboard moved under Reports when that page was
              split into a read surface and a work surface; /acceptance below
              still answers, because it is in people's bookmarks.

              /drive-test is NOT a bookmark alias any more. It used to redirect
              to the dashboard; it is now the drive test work screen, which is
              what a person typing it is looking for. The dashboard keeps its
              own path under Reports and its sidebar item. */}
          <Route path="/drive-test" element={<Protected need={{ any: [F.DT_ASSIGNMENT, F.DT_REVIEW, F.DT_HISTORY, F.ASSIGN_ALL_PROVINCES] }}><DriveTest /></Protected>} />
          {/* The dashboard's drill-through: the sites behind any figure on it.
              A deeper path than /drive-test, which is exact and does not
              swallow it. */}
          <Route path="/drive-test/sites" element={<Protected need={F.INSIGHTS_DRIVE_TEST}><DriveTestSiteList /></Protected>} />
          <Route path="/health-check" element={<Protected need={{ any: [F.HC_ASSIGN, F.HC_RESULTS, F.ASSIGN_ALL_PROVINCES] }}><HealthCheck /></Protected>} />
          <Route path="/my-health-check" element={<Protected need={F.MY_HEALTH_CHECK}><MyHealthCheck /></Protected>} />
          <Route path="/my-drive-tests" element={<Protected need={F.MY_DRIVE_TESTS}><MyDriveTests /></Protected>} />
          <Route path="/my-submissions" element={<Navigate to="/explorer" replace />} />
          <Route
            path="/my-fix-queue"
            element={
              <Protected need={F.FIX_QUEUE}>
                <MyFixQueue />
              </Protected>
            }
          />
          <Route path="/explorer" element={<Protected need={AREA.EXPLORER}><ExplorerFrame /></Protected>}>
            <Route index element={<ExplorerList />} />
            <Route path="sites/:workItemId" element={<SiteRecord />} />
          </Route>
          <Route path="/work-items" element={<WorkItemsRedirect />} />
          <Route path="/work-items/:id" element={<WorkItemRedirect />} />
          {/* The Action Center was removed (UEP-05): Home shows each user's
              pending work. Old bookmarks, with or without ?view=, land there. */}
          <Route path="/action-center" element={<Navigate to="/home" replace />} />
          <Route path="/notifications" element={<Navigate to="/home" replace />} />
          {/* The acceptance workspace. /my-work/v/:villageId makes one
              village linkable, so "look at this one" is a URL rather than a
              description of where to click.

              One splat route rather than two paths on purpose: two Route
              entries pointing at the same component are still two routes to
              React Router, so selecting a village unmounted the workspace and
              remounted it — silently resetting the chosen bucket and the
              search box on every click. */}
          <Route path="/filing" element={<FilingRedirect />} />
          <Route path="/filing/:authority" element={<FilingRoute />} />
          <Route path="/filing/:authority/letter" element={<FilingRoute letter />} />
          <Route path="/acceptance/basket" element={<Protected need={F.MY_BASKET}><BasketPage /></Protected>} />
          <Route path="/my-work/*" element={<FilingRedirect />} />
          {/* ICT and CRA validation (UEP-16): the PM's and coordinators'. */}
          <Route
            path="/validation/:authority"
            element={<ValidationRoute />}
          />
          <Route path="/validation" element={<Navigate to="/validation/ict" replace />} />
          {/* Admin is not offered the monthly plan queue (URL-only API access),
              so this shows them no access: setting a contractor's monthly
              target is an operational act and Admin is a systems role. */}
          <Route
            path="/monthly-plan"
            element={
              <Protected need={canOpenMonthlyPlan}>
                <MonthlyPlan />
              </Protected>
            }
          />
          {/* The Mojri list comes in on Admin > Data, like every other file. */}
          <Route path="/mojri-tracker" element={<Navigate to="/admin/data" replace />} />
          {/* UEP-21: PM, Coordinator and Viewer; the server scopes and gates acting. */}
          <Route path="/submissions" element={<Protected need={AREA.SUBMISSIONS}><Submissions /></Protected>} />
          <Route path="/submissions/batches/:number" element={<Protected need={AREA.SUBMISSIONS}><Submissions /></Protected>} />
          <Route path="/acceptance" element={<FilingRedirect />} />
          <Route path="/my-acceptance" element={<FilingRedirect />} />
          {/* Admin (UEP-84): nine pages with one frame, message and motion switch. */}
          <Route element={<AdminArea />}>
            <Route path="/admin" element={<AdminRoute />} />
            <Route path="/admin/people" element={<Protected need={PEOPLE_NEED}><People /></Protected>} />
            <Route path="/admin/people/:id" element={<Protected need={F.USERS}><PersonPage /></Protected>} />
            <Route path="/admin/contractors" element={<Protected need={F.CONTRACTORS}><Contractors /></Protected>} />
            <Route path="/admin/sla" element={<Protected need={F.SLA_POLICIES}><Sla /></Protected>} />
            <Route path="/admin/problem-categories" element={<Protected need={F.PROBLEM_CATEGORIES}><ProblemCategories /></Protected>} />
            <Route path="/admin/reasons" element={<Protected need={F.REASONS}><Reasons /></Protected>} />
            <Route path="/admin/data" element={<Protected need={DATA_NEED}><Data /></Protected>} />
            <Route path="/admin/sign-in-page" element={<Protected need={F.SIGNIN_SETTINGS}><SignInPage /></Protected>} />
            <Route path="/admin/system" element={<Protected need={SYSTEM_NEED}><System /></Protected>} />
          </Route>
          <Route path="/admin/provinces" element={<Navigate to="/admin/people?view=provinces" replace />} />
          <Route path="/admin/activity" element={<Protected need={F.USER_ACTIVITY}><ActivityPage /></Protected>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
