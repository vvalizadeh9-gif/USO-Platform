import { useSearchParams } from 'react-router-dom'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import DropCard from './data/DropCard'
import History from './data/History'
import Steps from './data/Steps'
import Templates from './data/Templates'
import useIntake from './data/useIntake'
import AdminPage from './kit/AdminPage'
import '../../styles/admin-upload.css'

const UPLOADS = { any: [[F.CPM_IMPORT, 'edit'], [F.DATA_IMPORT, 'edit'], [F.MOJRI_UPLOAD, 'edit'], [F.BUDGET_SOURCES, 'edit']] }
const VIEWS = [{ value: 'in', label: 'Bring in' }, { value: 'history', label: 'History' }]

/** The three lists of files that came in, those this person may see. */
function useFilesIn(user) {
  const reads = [
    { sees: can(user, F.IMPORT_HISTORY), url: '/admin/cpm/import-history', kinds: ['cpm'] },
    { sees: can(user, F.DATA_IMPORT), url: '/data-import/batches', kinds: ['dt', 'ict', 'cra'] },
    { sees: can(user, F.BUDGET_SOURCES), url: '/budget/sources', kinds: ['budget'] },
  ]
  const { data, error, reload } = useReads(reads.filter((r) => r.sees).map(({ url }) => ({ url })))
  // The answers stand in the order of the reads that were made.
  const answers = [...(data ?? [])]
  const [cpm, work, budget] = reads.map((r) => (r.sees && data ? answers.shift() : []))
  const kinds = reads.filter((r) => r.sees).flatMap((r) => r.kinds)
  return { cpm, work, budget, kinds, ready: Boolean(data), error, reload }
}

/** Admin > Data: every file goes in here, and History has every one that did. */
export default function Data() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const files = useFilesIn(user)
  const intake = useIntake({ keepsDone: files.kinds.length > 0, onDone: files.reload })
  const hasHistory = files.kinds.length > 0
  const view = hasHistory && params.get('view') === 'history' ? 'history' : 'in'
  const show = (next) => setParams(next === 'history' ? { view: next } : {}, { replace: true })
  const uploads = meets(user, UPLOADS)
  return (
    <AdminPage title="Data" switcher={hasHistory && <WordSwitch label="Show" options={VIEWS} value={view} onChange={show} />}>
      <div className="adm-place is-fit">
        {view === 'history' ? <History {...files} /> : (
          <div className={`up-page${uploads ? '' : ' is-templates'}`}>
            {uploads && <Steps intake={intake} />}
            {uploads && <DropCard intake={intake} onSeeHistory={() => show('history')} />}
            <Templates />
          </div>
        )}
      </div>
    </AdminPage>
  )
}
