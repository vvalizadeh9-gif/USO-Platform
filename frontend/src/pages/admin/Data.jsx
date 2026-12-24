import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import BroughtIn from './data/BroughtIn'
import DropCard from './data/DropCard'
import Templates from './data/Templates'
import AdminPage from './kit/AdminPage'

const UPLOADS = { any: [[F.CPM_IMPORT, 'edit'], [F.DATA_IMPORT, 'edit'], [F.MOJRI_UPLOAD, 'edit'], [F.BUDGET_SOURCES, 'edit']] }

/** Admin > Data: every file goes in here, and can be seen or taken out. */
export default function Data() {
  const { user } = useAuth()
  const seesCpm = can(user, F.IMPORT_HISTORY)
  const seesWork = can(user, F.DATA_IMPORT)
  const seesBudget = can(user, F.BUDGET_SOURCES)
  const { data, error, reload } = useReads([
    ...(seesCpm ? [{ url: '/admin/cpm/import-history' }] : []),
    ...(seesWork ? [{ url: '/data-import/batches' }] : []),
    ...(seesBudget ? [{ url: '/budget/sources' }] : []),
  ])
  // The answers stand in the order of the reads above.
  const answers = [...(data ?? [])]
  const [cpm, work, budget] = [seesCpm, seesWork, seesBudget].map((sees) => (sees && data ? answers.shift() : []))
  return (
    <AdminPage title="Data">
      <div className="adm-place is-fit">
        <div className="adm-two is-data">
          {meets(user, UPLOADS) && <DropCard onDone={reload} />}
          <div className="adm-col">
            <Templates />
            {(seesCpm || seesWork || seesBudget) && <BroughtIn cpm={cpm} work={work} budget={budget} ready={Boolean(data)} error={error} reload={reload} />}
          </div>
        </div>
      </div>
    </AdminPage>
  )
}
