import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/client'
import BatchesPage from './dtapp/BatchesPage'
import MyDriveTestsPage from './dtapp/MyDriveTestsPage'
import { useLoad } from './dtapp/useLoad'

const loadBatches = () => api.get('/assignments/drive-tests/mine').then((r) => r.data)
/** An address that names any of these is a list of sites, over all batches. */
const OF_SITES = ['tab', 'item', 'status', 'q']

/** /my-drive-tests: the batches, and `?batch=` the sites of one (UEP-130).
 * `?tab=submitted`; `?item=` opens a site, and `?status=` shows the new ones or
 * those sent back (Home's two rows): these go over all batches. */
export default function MyDriveTests() {
  const [params, setParams] = useSearchParams()
  const batchId = Number(params.get('batch')) || null
  const list = useLoad(loadBatches, 'batches', { memo: 'dt:my-batches' })
  const batch = useMemo(() => list.data?.find((b) => b.id === batchId) ?? null, [list.data, batchId])
  const isBatches = !batchId && !OF_SITES.some((key) => params.has(key))

  const onView = useCallback((view) => setParams((old) => {
    const next = new URLSearchParams({ tab: view === 'sent' ? 'submitted' : 'todo' })
    if (old.get('batch')) next.set('batch', old.get('batch'))
    return next
  }), [setParams])
  const onOpen = useCallback((one) => setParams({ batch: one.id, tab: one.owed ? 'todo' : 'submitted' }), [setParams])
  if (isBatches) return <BatchesPage list={list} onOpen={onOpen} />

  const item = Number(params.get('item')) || null
  return (
    <MyDriveTestsPage key={`${batchId} ${item}`} view={params.get('tab') === 'submitted' ? 'sent' : 'todo'} onView={onView} itemId={item} batch={batch}
      status={params.get('status') ?? ''} late={params.get('status') === 'late'} find={params.get('q') ?? ''} />
  )
}
