import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import BroughtIn from './data/BroughtIn'
import DropCard from './data/DropCard'
import { ERASE, EraseCard, EraseSheet } from './data/Erase'
import Templates from './data/Templates'
import AdminPage from './kit/AdminPage'

const UPLOADS = { any: [[F.CPM_IMPORT, 'edit'], [F.DATA_IMPORT, 'edit'], [F.MOJRI_UPLOAD, 'edit']] }

/** Admin > Data: every file goes in here, and can be seen, taken out or erased. */
export default function Data() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const seesCpm = can(user, F.IMPORT_HISTORY)
  const seesWork = can(user, F.DATA_IMPORT)
  const { data, error, reload } = useReads([
    ...(seesCpm ? [{ url: '/admin/cpm/import-history' }] : []),
    ...(seesWork ? [{ url: '/data-import/batches' }] : []),
  ])
  const canErase = can(user, F.CPM_IMPORT, 'edit')
  const erase = canErase && params.get('erase') in ERASE ? params.get('erase') : null
  return (
    <AdminPage title="Data">
      <div className="adm-place">
        <div className="adm-two is-data">
          {meets(user, UPLOADS) && <DropCard onDone={reload} />}
          <div className="adm-col">
            <Templates />
            {(seesCpm || seesWork) && <BroughtIn cpm={seesCpm ? data?.[0] : []} work={seesWork ? data?.at(-1) : []} ready={Boolean(data)} error={error} reload={reload} />}
          </div>
          {canErase && <EraseCard onAsk={(kind) => setParams({ erase: kind })} />}
        </div>
      </div>
      {erase && <EraseSheet key={erase} kind={erase} onErased={reload} onClose={() => setParams({})} />}
    </AdminPage>
  )
}
