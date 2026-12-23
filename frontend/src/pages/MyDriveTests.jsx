import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import MyDriveTestsPage from './dtapp/MyDriveTestsPage'

/** /my-drive-tests: `?tab=submitted`; `?item=` opens a site, and `?status=`
 * shows the new ones or those sent back (Home's two rows). */
export default function MyDriveTests() {
  const [params, setParams] = useSearchParams()
  const onView = useCallback((view) => setParams({ tab: view === 'sent' ? 'submitted' : 'todo' }), [setParams])
  const item = Number(params.get('item')) || null
  return (
    <MyDriveTestsPage key={item} view={params.get('tab') === 'submitted' ? 'sent' : 'todo'} onView={onView} itemId={item}
      status={params.get('status') ?? ''} late={params.get('status') === 'late'} find={params.get('q') ?? ''} />
  )
}
