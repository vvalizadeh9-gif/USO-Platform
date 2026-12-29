import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useReads } from '../../../lib/useReads'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Face, Quiet } from '../kit/parts'
import { placesText } from '../kit/provinces'

const API = '/assignment-owner'

function PersonRow({ person, isOwner, onChoose }) {
  return (
    <li className={isOwner ? 'is-owner' : undefined}>
      <Face name={person.full_name} />
      <b>{person.full_name}</b>
      <span className="adm-own-where">{isOwner ? 'All provinces for assignment' : placesText(person.provinces)}</span>
      {isOwner && <span className="adm-own-tag"><Glyph name="tick" size={18} />Assignment owner</span>}
      {isOwner ? <Quiet aria-label={`Remove ${person.full_name} as owner`} onClick={() => onChoose(null)}>Remove</Quiet>
        : <Quiet aria-label={`Make ${person.full_name} the owner`} onClick={() => onChoose(person)}>Make owner</Quiet>}
    </li>
  )
}

/** The one coordinator who assigns health checks and drive tests in all
 * provinces. The others only see the progress (UEP-114). */
export default function AssignmentOwnerView() {
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: API }])
  if (!data) return <PageWait error={error} onRetry={reload} />
  const { owner_id: ownerId, coordinators } = data[0]
  const put = async (id) => {
    await api.put(API, { user_id: id })
    await reload()
  }
  const choose = async (person) => {
    try {
      await put(person?.id ?? null)
      say(person ? `${person.full_name} is now the assignment owner` : 'No owner now. Only the PM assigns', () => put(ownerId))
    } catch (err) { fail(err) }
  }
  return (
    <section className="adm-card adm-own" aria-label="Assignment owner">
      <p>Choose one coordinator to assign health checks and drive tests in all provinces. The other coordinators only see the progress. The PM can always assign.</p>
      <ul>{coordinators.map((person) => <PersonRow key={person.id} person={person} isOwner={person.id === ownerId} onChoose={choose} />)}</ul>
    </section>
  )
}
