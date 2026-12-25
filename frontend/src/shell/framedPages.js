import { matchPath } from 'react-router-dom'

/**
 * The pages drawn in the UEP design system's own frame (UEP-75), light only:
 * their top bar is the page's, their side bar the shell's (InsightsSideBar).
 * Explorer has no side bar (UEP-81). A page joins by adding its route pattern.
 */
const FRAMED_PAGES = [
  { path: '/reports/drive-test', sideBar: true },
  { path: '/reports/acceptance', sideBar: true },
  { path: '/reports/status', sideBar: true },
  { path: '/reports/map', sideBar: true },
  { path: '/reports/activity', sideBar: true },
  { path: '/reports/ranking', sideBar: true },
  { path: '/reports/gaps', sideBar: true },
  { path: '/reports/budget', sideBar: true },
  { path: '/reports/contractors', sideBar: true },
  { path: '/rollout', sideBar: true },
  { path: '/drive-test/sites', sideBar: true },
  // Acceptance (UEP-82)
  { path: '/filing/:authority', sideBar: true },
  { path: '/filing/:authority/letter', sideBar: true },
  { path: '/validation/:authority', sideBar: true },
  { path: '/acceptance/basket', sideBar: true },
  // Explorer (UEP-81)
  { path: '/explorer', sideBar: false },
  { path: '/explorer/sites/:workItemId', sideBar: false },
  // Drive test (UEP-83)
  { path: '/health-check', sideBar: true },
  { path: '/drive-test', sideBar: true },
  { path: '/submissions', sideBar: true },
  { path: '/submissions/batches/:number', sideBar: true },
  { path: '/my-health-check', sideBar: true },
  { path: '/my-drive-tests', sideBar: true },
  { path: '/my-submissions', sideBar: true },
  { path: '/my-fix-queue', sideBar: true },
  // Monthly plan (UEP-84)
  { path: '/monthly-plan', sideBar: true },
  // Admin (UEP-84)
  { path: '/admin', sideBar: true },
  { path: '/admin/people', sideBar: true },
  { path: '/admin/people/:id', sideBar: true },
  { path: '/admin/contractors', sideBar: true },
  { path: '/admin/sla', sideBar: true },
  { path: '/admin/problem-categories', sideBar: true },
  { path: '/admin/reasons', sideBar: true },
  { path: '/admin/data', sideBar: true },
  { path: '/admin/sign-in-page', sideBar: true },
  { path: '/admin/system', sideBar: true },
  { path: '/admin/activity', sideBar: true },
]

/** The page's frame, or undefined for a page that is not framed. */
export const framedPage = (pathname) => FRAMED_PAGES.find((page) => matchPath(page.path, pathname))

export const isFramedPage = (pathname) => Boolean(framedPage(pathname))
