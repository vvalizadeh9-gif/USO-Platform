import { useSearchParams } from 'react-router-dom'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import { ERASE, EraseCards, EraseSheet } from './data/Erase'
import AdminPage, { PageWait } from './kit/AdminPage'
import BackupFiles from './system/BackupFiles'
import Story from './system/Story'
import Vitals from './system/Vitals'

const VIEWS = [
  { value: 'now', label: 'Now', need: F.SYSTEM_HEALTH },
  { value: 'backup', label: 'Backup', need: [F.BACKUP_FILES, 'edit'] },
  { value: 'history', label: 'History', need: F.AUDIT_LOG },
  { value: 'erase', label: 'Erase data', need: [F.CPM_IMPORT, 'edit'] },
]

function Health() {
  const { user } = useAuth()
  const { data, error, reload } = useReads([{ url: '/admin/system-health' }])
  if (!data) return <PageWait error={error} onRetry={reload} />
  return <Vitals health={data[0]} canEdit={can(user, F.SYSTEM_HEALTH, 'edit')} reload={reload} />
}

function Erasing({ kind, onAsk }) {
  return (
    <>
      <EraseCards onAsk={onAsk} />
      {kind in ERASE && <EraseSheet key={kind} kind={kind} onErased={() => {}} onClose={() => onAsk(null)} />}
    </>
  )
}

/** Admin > System: how UEP is doing now, a backup file, everything that happened, and erasing data. */
export default function System() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const views = VIEWS.filter((v) => meets(user, v.need))
  const asked = params.has('erase') ? 'erase' : params.get('view')
  const view = views.find((v) => v.value === asked)?.value ?? views[0].value
  const switcher = views.length > 1 && <WordSwitch label="Show" options={views} value={view} onChange={(v) => setParams(v === views[0].value ? {} : { view: v })} />
  return (
    <AdminPage title="System" switcher={switcher}>
      <div className="adm-place is-fit" key={view}>
        {view === 'now' && <Health />}
        {view === 'backup' && <BackupFiles />}
        {view === 'history' && <Story seesActivity={can(user, F.USER_ACTIVITY)} />}
        {view === 'erase' && <Erasing kind={params.get('erase')} onAsk={(kind) => setParams({ view: 'erase', ...(kind && { erase: kind }) })} />}
      </div>
    </AdminPage>
  )
}
