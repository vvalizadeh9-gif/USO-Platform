import { motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { PAGE_MODE, PageModeContext } from '../components/pageMode'
import ErrorBoundary from '../components/ErrorBoundary'
import PageHeader from '../components/PageHeader'
import { useAuth } from '../context/AuthContext'
import AppHeader from './AppHeader'
import AppRail from './AppRail'
import InsightsSideBar from './InsightsSideBar'
import MobileBar from './MobileBar'
import { hasHome } from '../lib/roles'
import { appRoute, appState, appsFor, locate } from './appRegistry'
import { useHomeData } from './HomeData'
import { useSessionKeepAlive } from './useSessionKeepAlive'
import { PageCrumbContext } from './crumbs'
import { ShellContext } from './shellContext'
import { useApplyTheme } from './theme'
import { useMediaQuery } from './useMediaQuery'
import { lastListSearch } from '../pages/explorer/listModel'
import '../styles/shell.css'

const UUI_PAGES = new Set(['/reports/drive-test'])

/** UEP-75: the Insights pages drawn in the UEP design system's own frame
 * (InsightsSideBar here, components/insights-kit/InsightsPage in the page).
 * Light only. A page joins by adding its route when it is redesigned. */
const FRAMED_PAGES = new Set(['/reports/acceptance', '/reports/status', '/reports/map', '/reports/activity', '/reports/ranking', '/reports/gaps'])

/**
 * Which page a URL belongs to, for the transition animation: the first path
 * segment (the second under Reports). Anything deeper is the page's own state
 * and must not remount it.
 */
function pageKey(pathname) {
  const [, section, sub] = pathname.split('/')
  return section === 'reports' ? `reports/${sub}` : section
}

/** "/ {App}" inside an app, nothing on Home; "/ Explorer / W4303" on a
 * site's record page (the page names its site through usePageCrumb). */
// eslint-disable-next-line react-refresh/only-export-components -- tested on its own
export function crumbsFor(pathname, app, pageCrumb = null, listSearch = '') {
  if (pathname === '/home' || !app) return []
  // On a record page the app crumb goes back to the list with its filters.
  const to = pageCrumb && app.id === 'explorer' ? `${appRoute(app)}${listSearch}` : appRoute(app)
  const crumbs = [{ label: app.name, to, state: appState(app) }]
  // A page names one crumb (a site ID), or a trail of them (UEP-21:
  // Submissions / Batch #40), each { label, to? }.
  if (Array.isArray(pageCrumb)) crumbs.push(...pageCrumb)
  else if (pageCrumb) crumbs.push({ label: pageCrumb })
  return crumbs
}

const LAST_APP_KEY = 'uep.lastApp'

function readLastApp() {
  try {
    return sessionStorage.getItem(LAST_APP_KEY)
  } catch {
    return null
  }
}

/** Phones keep the UEP-13 §3.15 layout: the slim header and the bottom bar. */
const PHONE = '(max-width: 767px)'

const SKINNED_APPS = new Set(['explorer', 'drive-test'])

/**
 * Every signed-in page (UEP-47, Design C): the rail on the left holds the app
 * chrome; the page draws its own 52px PageHeader, fed the breadcrumb and the
 * apps through ShellContext. A page with no PageHeader yet gets a plain one
 * from the shell, so search is reachable everywhere. Home has neither rail nor
 * page header (UEP-73); a page in FRAMED_PAGES has its own side bar and top bar
 * (UEP-75). On a phone the old slim header and the bottom bar stay. See docs/design/navigation.md.
 */
export default function AppShell() {
  const { user, logout, mustChangePassword } = useAuth()
  const location = useLocation()
  const { counts, late } = useHomeData()
  const [pageMode, setPageMode] = useState(PAGE_MODE.scroll)
  const [pageCrumb, setPageCrumb] = useState(null)
  const pageModeValue = useMemo(() => ({ setMode: setPageMode }), [])
  useSessionKeepAlive(Boolean(user))
  // UEP-73: Home has its own top bar on its band (no rail, no page header)
  // and is light only, with everything that opens from it.
  const onHome = location.pathname === '/home'
  const framed = FRAMED_PAGES.has(location.pathname)
  useApplyTheme(onHome || framed ? 'light' : null)
  const phone = useMediaQuery(PHONE)
  const [headers, setHeaders] = useState(0)
  const registerHeader = useCallback(() => {
    setHeaders((n) => n + 1)
    return () => setHeaders((n) => n - 1)
  }, [])

  // While an administrator-issued password is outstanding every app answers
  // 403, so none is offered.
  const apps = useMemo(
    () => (mustChangePassword ? [] : appsFor(user)),
    [mustChangePassword, user],
  )
  // UEP-55: Rollout today is the Viewer's home: the same collapsed rail, and
  // no page header (the page has no tabs, search or filters).
  const rollout = location.pathname === '/rollout'
  const isHome = onHome || rollout
  // UEP-63: the Untitled UI look, on these two pages only (styles/untitled-ui.css).
  const uui = UUI_PAGES.has(location.pathname)
  // A page shared by two apps (a dashboard in its own app and in Insights)
  // stays in the app the user opened: the link's state says which, else the
  // app last shown (kept for the tab, so a reload keeps it too).
  const lastApp = useRef(readLastApp())
  const preferAppId = location.state?.app ?? lastApp.current
  const { app, page } = locate(apps, location.pathname, location.search, preferAppId)
  // UEP-52: Explorer and the Drive test app take Home's palette, so they follow the theme.
  const skinned = !isHome && SKINNED_APPS.has(app?.id)
  useEffect(() => {
    if (!app) return
    lastApp.current = app.id
    try {
      sessionStorage.setItem(LAST_APP_KEY, app.id)
    } catch {
      // Storage blocked: the app is still kept for this page's lifetime.
    }
  }, [app])

  const crumbs = useMemo(
    () => crumbsFor(location.pathname, app, pageCrumb, pageCrumb ? lastListSearch() : ''),
    [location.pathname, app, pageCrumb],
  )
  const shell = useMemo(() => ({ apps, crumbs, phone, registerHeader }), [apps, crumbs, phone, registerHeader])

  return (
    <div className="uep-shell">
      {phone && <AppHeader user={user} apps={apps} crumbs={crumbs} onSignOut={logout} />}
      <ShellContext.Provider value={shell}>
        <div className="uep-shell-body">
          {!phone && framed && <InsightsSideBar app={app} activePage={page} />}
          {!phone && !onHome && !framed && (
            <AppRail app={rollout ? null : app} activePage={page} counts={counts} late={late}
              apps={apps} user={user} home={rollout} pinned={rollout ? apps.find((a) => a.id === 'insights') : null}
              onSignOut={logout} />
          )}
          <main className={`main main-${pageMode} uep-shell-main ${isHome ? 'is-home' : ''} ${skinned ? 'is-skin' : ''} ${uui ? 'uui' : ''} ${framed ? 'is-framed' : ''}`.trim()}>
            {!phone && !isHome && headers === 0 && <PageHeader fallback title={page?.label ?? app?.name ?? 'UEP'} />}
            <PageCrumbContext.Provider value={setPageCrumb}>
            <PageModeContext.Provider value={pageModeValue}>
              <motion.div
                key={pageKey(location.pathname)}
                className="page-outlet"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.12 }}
              >
                <ErrorBoundary level="page" resetKey={location.pathname}>
                  <Outlet />
                </ErrorBoundary>
              </motion.div>
            </PageModeContext.Provider>
            </PageCrumbContext.Provider>
          </main>
        </div>
      </ShellContext.Provider>
      <MobileBar apps={apps} hasHome={hasHome(user?.role?.name)} />
    </div>
  )
}
