import { useSearchParams } from 'react-router-dom'
import SelectField from '../../components/insights-kit/SelectField'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../lib/access'
import { provinceName } from '../../lib/provinceNames'
import { useReads } from '../../lib/useReads'
import DropCard from './data/DropCard'
import History from './data/History'
import Steps from './data/Steps'
import Templates from './data/Templates'
import useIntake from './data/useIntake'
import { cpmName } from './data/whatChanged/files'
import WhatChanged from './data/whatChanged/WhatChanged'
import AdminPage from './kit/AdminPage'
import '../../styles/admin-upload.css'

const UPLOADS = { any: [[F.CPM_IMPORT, 'edit'], [F.DATA_IMPORT, 'edit'], [F.MOJRI_UPLOAD, 'edit'], [F.BUDGET_SOURCES, 'edit']] }
const TEMPLATES = { any: [F.DATA_IMPORT, F.MOJRI_TEMPLATE] }
const NAMES = { in: 'Import', history: 'History', changed: 'What changed' }

/** The views of the page this person may open, in order. */
function viewsOf(user, hasHistory) {
  const may = { in: meets(user, UPLOADS) || meets(user, TEMPLATES), history: hasHistory, changed: can(user, F.CPM_CHANGES) }
  return Object.keys(NAMES).filter((key) => may[key]).map((value) => ({ value, label: NAMES[value] }))
}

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

/** Which CPM file the page is about, the one it is compared with, and the province. */
function ChangedFilters({ files, fileId, province, onChange }) {
  const file = files.find((f) => String(f.id) === fileId) ?? files[0]
  const { data } = useReads([{ url: '/admin/cpm/comparisons/provinces' }])
  const provinces = [{ value: '', label: 'All provinces' }, ...(data?.[0] ?? []).map((p) => ({ value: p, label: provinceName(p) })).sort((a, b) => a.label.localeCompare(b.label))]
  return (
    <>
      <SelectField label="CPM file" options={files.map((f) => ({ value: String(f.id), label: cpmName(f) }))} value={String(file.id)} changed={file !== files[0]} onChange={(next) => onChange({ file: next })} />
      <SelectField label="Province" options={provinces} value={province} changed={Boolean(province)} onChange={(next) => onChange({ province: next })} />
    </>
  )
}

/** Admin > Data: every file goes in here, and History has every one that did. */
export default function Data() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const files = useFilesIn(user)
  const province = params.get('province') ?? ''
  const compared = useReads(can(user, F.CPM_CHANGES) ? [{ url: '/admin/cpm/comparisons', params: province ? { province } : {} }] : [])
  const intake = useIntake({ keepsDone: files.kinds.length > 0, onDone: () => { files.reload(); compared.reload() } })
  const hasHistory = files.kinds.length > 0
  const views = viewsOf(user, hasHistory)
  const view = (views.find((v) => v.value === params.get('view')) ?? views[0])?.value
  const show = (next, more = {}) => setParams(Object.fromEntries(Object.entries({ view: next === 'in' ? '' : next, ...more }).filter(([, v]) => v)), { replace: true })
  const showChanged = (more) => show('changed', { file: params.get('file'), province, ...more })
  const cpmFiles = compared.data?.[0]
  const uploads = meets(user, UPLOADS)
  // An import is compared a moment after an upgrade, so it may not be there yet.
  const comparedOf = (importId) => cpmFiles?.find((f) => f.import_id === importId)?.id
  return (
    <AdminPage title="Data" switcher={views.length > 1 && <WordSwitch label="Show" options={views} value={view} onChange={(next) => show(next)} />}
      filters={view === 'in' ? <Templates /> : view === 'changed' && cpmFiles?.length > 0 && <ChangedFilters files={cpmFiles} fileId={params.get('file')} province={province} onChange={showChanged} />}>
      <div className="adm-place is-fit">
        {view === 'history' && <History {...files} comparedOf={comparedOf} onWhatChanged={(id) => show('changed', { file: id })} />}
        {view === 'changed' && <WhatChanged files={cpmFiles} fileId={Number(params.get('file'))} province={province} error={compared.error} onRetry={compared.reload} />}
        {view === 'in' && (
          <div className={`up-page is-one${uploads ? '' : ' is-templates'}`}>
            {uploads && intake.phase !== 'idle' && <Steps intake={intake} />}
            {uploads && <DropCard intake={intake} onSeeHistory={() => show('history')} />}
          </div>
        )}
      </div>
    </AdminPage>
  )
}
