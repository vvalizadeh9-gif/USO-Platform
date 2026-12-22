import { matchPath } from 'react-router-dom'

/** The pages drawn in the UEP design system's own frame (UEP-75): the side bar
 * is InsightsSideBar and the page draws its band and top bar with
 * components/insights-kit/InsightsPage. Light only. A page joins by adding its
 * route pattern when it is redesigned. */
const FRAMED_PAGES = [
  '/reports/acceptance',
  '/reports/status',
  '/reports/map',
  '/reports/activity',
  '/reports/ranking',
  '/reports/gaps',
  // Acceptance (UEP-82)
  '/filing/:authority',
  '/filing/:authority/letter',
  '/validation/:authority',
  '/acceptance/basket',
  // Drive test (UEP-83)
  '/health-check',
  '/drive-test',
  '/submissions',
  '/submissions/batches/:number',
  '/my-health-check',
  '/my-drive-tests',
  '/my-submissions',
]

export const isFramedPage = (pathname) => FRAMED_PAGES.some((pattern) => matchPath(pattern, pathname))
