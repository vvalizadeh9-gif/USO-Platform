import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import MySubmissionsPage from './dtapp/MySubmissionsPage'

const VIEWS = ['all', 'no', 'yes']

/** /my-submissions: a contractor's own sites that went to ICT, or did not yet. */
export default function MySubmissions() {
  const [params, setParams] = useSearchParams()
  const onView = useCallback((view) => setParams(view === VIEWS[0] ? {} : { view }), [setParams])
  const view = params.get('view')
  return <MySubmissionsPage view={VIEWS.includes(view) ? view : VIEWS[0]} onView={onView} find={params.get('q') ?? ''} />
}
