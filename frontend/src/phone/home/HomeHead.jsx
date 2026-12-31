import { useNavigate } from 'react-router-dom'
import UepMark from '../../components/UepMark'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, isOffered } from '../../lib/access'
import { greeting } from '../../pages/home/homeLogic'
import { RoundButton } from '../kit/Heads'
import { useLayers } from '../shell/history'

/** The greeting; a small phone has no room for the name. */
function Hello({ user }) {
  const name = user.first_name || (user.full_name || '').split(' ')[0]
  return <>{greeting()}{name && <span className="pn-name">, {name}</span>}</>
}

/** The yellow head of a start page.
 * @param {{ title?: string, note?: string, file?: import('../shell/ExportSheet').ExportFile }} props title: instead of the greeting; file: what its export holds */
export default function HomeHead({ title, note, file }) {
  const { user } = useAuth(), { openSheet } = useLayers(), navigate = useNavigate()
  const letter = (user.full_name || user.username || '?')[0]
  return (
    <header className="pn-hero">
      <div>
        <UepMark size={40} bare className="pn-mark" />
        {file && <RoundButton line="download" label="Export" onClick={() => openSheet({ name: 'export', file })} />}
        {isOffered(user, FEATURE.EXPLORER) && <RoundButton line="search" label="Search sites" onClick={() => navigate('/explorer?find=1')} />}
        <button type="button" className="pn-round pn-me" aria-label="Your account" onClick={() => openSheet({ name: 'me' })}>{letter}</button>
      </div>
      <h1>{title ?? <Hello user={user} />}</h1>
      <p>{note ?? ' '}</p>
    </header>
  )
}
