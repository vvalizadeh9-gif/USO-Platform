import { useCallback } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import SubmissionsPage from './dtapp/submissions/SubmissionsPage'

const DEFAULT_VIEW = 'ready'

/** /submissions (`?view=`) and /submissions/batches/:number, one page, so the
 * open batch changes without the page being drawn again. */
export default function SubmissionsRoute() {
  const { number } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const onView = useCallback((view) => navigate(view === DEFAULT_VIEW ? '/submissions' : `/submissions?view=${view}`), [navigate])
  const onBatch = useCallback((next) => navigate(`/submissions/batches/${next}`, { replace: true }), [navigate])
  const view = number ? 'batches' : params.get('view') || DEFAULT_VIEW
  return <SubmissionsPage view={view} onView={onView} number={Number(number) || undefined} onBatch={onBatch} find={params.get('q') ?? ''} />
}
