import { motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { PAGE_MODE, PageModeContext } from '../components/pageMode'
import ErrorBoundary from '../components/ErrorBoundary'
import PageHeader from '../components/PageHeader'
import { useAuth } from '../context/AuthContext'
import AppRail from './AppRail'
import { explorerSideBar } from './explorerStages'
import InsightsSideBar from './InsightsSideBar'
import MondayMail from './MondayMail'
import { withQuestions } from './pageGroups'
import { homeFor } from '../lib/roles'
import { framedPage } from './framedPages'
import { appRoute, appState, appsFor, locate } from './appRegistry'
import { useHomeData } from './HomeData'
import { waitingKinds } from './adminToday'
import { useSessionKeepAlive } from './useSessionKeepAlive'
import { useAdminToday } from './useAdminToday'
import { PageCrumbContext } from './crumbs'
import { ShellContext } from './shellContext'
import { useApplyTheme } from './theme'
import { lastListSearch } from '../pages/explorer/listModel'
import '../styles/shell.css'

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

const SKINNED_APPS = new Set(['drive-test'])

/**
 * Every signed-in page (UEP-47, Design C): the rail on the left holds the app
 * chrome; the page draws its own 52px PageHeader, fed the breadcrumb and the
 * apps through ShellContext. A page with no PageHeader yet gets a plain one
 * from the shell, so search is reachable everywhere. Home has neither rail nor
 * page header (UEP-73); a page in framedPages.js has its own frame (UEP-75):
 * a top bar, and a side bar unless it needs none. A phone has its own frame,
 * phone/PhoneShell.jsx (UEP-93). See docs/design/navigation.md.
 */
export default function AppShell() {
  const { user, logout, mustChangePassword } = useAuth()
  const location = useLocation()
  const { counts: homeCounts, late } = useHomeData()
  const adminToday = useAdminToday(mustChangePassword ? null : user)
  const counts = useMemo(() => ({ ...homeCounts, admin_today: waitingKinds(adminToday.data).length }), [homeCounts, adminToday.data])
  const [pageMode, setPageMode] = useState(PAGE_MODE.scroll)
  const [pageCrumb, setPageCrumb] = useState(null)
  const pageModeValue = useMemo(() => ({ setMode: setPageMode }), [])
  useSessionKeepAlive(Boolean(user))
  // UEP-73: Home has its own top bar on its band (no rail, no page header)
  // and is light only, with everything that opens from it.
  const onHome = location.pathname === '/home'
  const frame = framedPage(location.pathname)
  const framed = Boolean(frame)
  useApplyTheme(onHome || framed ? 'light' : null)
  const [headers, setHeaders] = useState(0)
  const registerHeader = useCallback(() => {
    setHeaders((n) => n + 1)
    return () => setHeaders((n) => n - 1)
  }, [])

  // UEP-55: Rollout today is the Viewer's home: it stands in Home's place in
  // the side bar, over the pages of Insights. Only who starts there has the
  // yellow side bar with these pages under questions (UEP-102).
  const rollout = location.pathname === '/rollout'
  const startsOnRollout = homeFor(user) === '/rollout'
  // While an administrator-issued password is outstanding every app answers
  // 403, so none is offered.
  const apps = useMemo(() => {
    if (mustChangePassword) return []
    return startsOnRollout ? withQuestions(appsFor(user)) : appsFor(user)
  }, [mustChangePassword, startsOnRollout, user])
  // A page shared by two apps (a dashboard in its own app and in Insights)
  // stays in the app the user opened: the link's state says which, else the
  // app last shown (kept for the tab, so a reload keeps it too).
  const lastApp = useRef(readLastApp())
  const preferAppId = location.state?.app ?? lastApp.current
  const { app, page } = locate(apps, location.pathname, location.search, preferAppId)
  const side = app?.id === 'explorer' ? explorerSideBar(app, location.pathname, location.search) : { app, page }
  // UEP-52: the Drive test app takes Home's palette, so it follows the theme.
  const skinned = !onHome && SKINNED_APPS.has(app?.id)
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
  const tab = onHome ? 'Home' : (Array.isArray(pageCrumb) ? pageCrumb.at(-1)?.label : pageCrumb) ?? (rollout ? 'Rollout today' : page?.title ?? (page && page.label !== app.name ? `${page.label}, ${app.name}` : page?.label))
  useEffect(() => { document.title = tab ? `${tab} | UEP` : 'UEP' }, [tab])
  const shell = useMemo(() => ({ apps, crumbs, registerHeader, adminToday }), [apps, crumbs, registerHeader, adminToday])

  // "/" only sends on to the role's start page: it draws no frame of its own,
  // or the old rail would be seen on the way.
  if (location.pathname === '/') return <Outlet />

  return (
    <div className="uep-shell">
      <a className="uep-skip" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById('content')?.focus() }}>Skip to content</a>
      <ShellContext.Provider value={shell}>
        <div className="uep-shell-body">
          {frame?.sideBar && <InsightsSideBar app={rollout ? apps.find((a) => a.id === 'insights') : side.app} activePage={side.page} counts={counts} home={startsOnRollout ? 'Rollout today' : 'Home'} onHome={rollout && startsOnRollout} foot={(rollout || startsOnRollout) && <MondayMail />} />}
          {!onHome && !framed && (
            <AppRail app={app} activePage={page} counts={counts} late={late} apps={apps} user={user} onSignOut={logout} />
          )}
          <main id="content" tabIndex={-1} className={`main main-${pageMode} uep-shell-main ${onHome ? 'is-home' : ''} ${skinned ? 'is-skin' : ''} ${framed ? 'is-framed' : ''}`.trim()}>
            {!onHome && headers === 0 && <PageHeader fallback title={page?.label ?? app?.name ?? 'UEP'} />}
            <PageCrumbContext.Provider value={setPageCrumb}>
            <PageModeContext.Provider value={pageModeValue}>
              {/* A page with its own band has its own entrance: the band stays. */}
              <motion.div
                key={pageKey(location.pathname)}
                className="page-outlet"
                initial={onHome || framed ? false : { opacity: 0 }}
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
    </div>
  )
}
