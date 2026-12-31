import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Glyph from '../../components/insights-kit/Glyph'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import RoleAccess from './access/RoleAccess'
import AdminPage, { PageWait } from './kit/AdminPage'
import { Go, Pick } from './kit/parts'
import AssignmentOwnerView from './people/AssignmentOwnerView'
import PeopleList, { SWITCHED_OFF } from './people/PeopleList'
import ProvincesView from './people/ProvincesView'
import { roleChoices } from './people/roles'
import { usePeople } from './people/usePeople'

const VIEWS = [
  { value: 'all', label: 'People', need: F.USERS },
  { value: 'provinces', label: 'Provinces', need: F.PROVINCE_ASSIGNMENTS },
  { value: 'owner', label: 'Assignment owner', need: F.ASSIGNMENT_OWNER },
  { value: 'access', label: 'Access', need: F.ACCESS },
]

const VIEW_OF = { provinces: <ProvincesView />, owner: <AssignmentOwnerView />, access: <RoleAccess /> }

function Everyone({ switcher }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { ready, people, roles, firms, error, reload } = usePeople()
  const [find, setFind] = useState(params.get('search') ?? '')
  const [role, setRole] = useState('')
  const canAdd = can(user, F.USERS, 'edit')
  const options = [['', 'All roles'], ...(ready ? roleChoices(roles) : []), ...(people?.some((p) => p.status === 'Inactive') ? [[SWITCHED_OFF, 'Switched off']] : [])]
  const filters = (
    <>
      <Pick label="Role" value={role} options={options} onChange={setRole} />
      {canAdd && <Go onClick={() => navigate('/admin/people/new')}><Glyph name="plus" size={18} />Add a person</Go>}
    </>
  )
  return (
    <AdminPage title="People" switcher={switcher} filters={filters} find={{ hint: 'Find a person', value: find, onChange: setFind }}>
      <div className="adm-place">
        {ready ? <PeopleList people={people} firms={firms} role={role} find={find} canAdd={canAdd} /> : <PageWait error={error} onRetry={reload} />}
      </div>
    </AdminPage>
  )
}

/** Admin > People: everyone, who has which province, and what each role may open. */
export default function People() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const views = VIEWS.filter((v) => can(user, v.need))
  const view = views.find((v) => v.value === params.get('view'))?.value ?? views[0].value
  const switcher = views.length > 1 && <WordSwitch label="Show" options={views} value={view} onChange={(v) => setParams(v === 'all' ? {} : { view: v })} />
  if (view === 'all') return <Everyone switcher={switcher} />
  return (
    <AdminPage title={can(user, F.USERS) ? 'People' : 'Provinces and access'} switcher={switcher}>
      <div className="adm-place" key={view}>{VIEW_OF[view]}</div>
    </AdminPage>
  )
}
