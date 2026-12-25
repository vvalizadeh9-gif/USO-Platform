import { Link, useLocation } from 'react-router-dom'
import { useGlidingPill } from '../../components/work-kit/useGlidingPill'
import { appState, locate } from '../../shell/appRegistry'
import { useShell } from '../../shell/shellContext'

/** The staff pages of the Drive test app in the order a site goes through them:
 * the page in the app registry, and its short name here. */
const STEPS = [
  ['hc-assign', 'HC'], ['hc-checks', 'HC review'], ['dt-assign', 'Assignment'], ['dt-tests', 'DT review'],
  ['submissions', 'Submissions'], ['remediation', 'Problematic'], ['history', 'History'],
]

/** Every page draws the bar anew; the highlight still glides from the last step. */
const pillAt = { current: null }

/** The way from step to step at the top of every staff page. The numbers of
 * waiting work stand in the side bar, not here again. Somebody with one
 * of them, or none, has no bar. */
export default function StepBar() {
  const { pathname, search } = useLocation()
  const { apps } = useShell()
  const app = apps.find((a) => a.id === 'drive-test')
  const steps = STEPS.flatMap(([id, name]) => {
    const page = app?.pages.find((p) => p.id === id)
    return page ? [{ page, name }] : []
  })
  const here = app && locate([app], pathname, search).page?.id
  const { ref, pillRef } = useGlidingPill(`${here} ${steps.length}`, pillAt)
  if (steps.length < 2) return null
  return (
    <nav ref={ref} className="wk-tabs dta-steps" aria-label="Steps">
      <i ref={pillRef} className="wk-pill" aria-hidden="true" />
      {steps.map(({ page, name }) => (
        <Link key={page.id} to={page.route} state={appState(app)} aria-current={page.id === here ? 'page' : undefined}>{name}</Link>
      ))}
    </nav>
  )
}
