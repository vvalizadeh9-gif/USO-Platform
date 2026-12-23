import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import MyHealthCheckPage from './dtapp/MyHealthCheckPage'

const idIn = (params, key) => Number(params.get(key)) || null

/** /my-health-check: `?view=sent`; `?task=` and `?assignment=` open a site. */
export default function MyHealthCheck() {
  const [params, setParams] = useSearchParams()
  const onView = useCallback((view) => setParams(view === 'sent' ? { view } : {}), [setParams])
  const task = idIn(params, 'task')
  const batch = idIn(params, 'assignment')
  return (
    <MyHealthCheckPage key={`${task} ${batch}`} view={params.get('view') === 'sent' ? 'sent' : 'todo'} onView={onView}
      taskId={task} batchId={batch} find={params.get('q') ?? ''} />
  )
}
