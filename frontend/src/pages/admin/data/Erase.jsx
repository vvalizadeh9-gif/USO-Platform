import { useState } from 'react'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAdmin } from '../kit/adminContext'
import { Go, Line, Quiet, Sheet } from '../kit/parts'
import { plural } from '../kit/words'

const CPM = ['Sites and work items', 'Villages and acceptances', 'Letters and Mojri statuses', 'Import history']
const STAYS = ['Users and roles', 'Provinces and contractors', 'Settings']
/** `phrase` is what the server asks for (app/api/admin.py). */
export const ERASE = {
  cpm: { name: 'Erase CPM data', icon: 'database', url: '/admin/cpm/wipe-data', phrase: 'ERASE ALL CPM DATA', short: 'Sites, villages, work, letters and imports.', gone: CPM, stays: [...STAYS, 'Files, notifications and history'] },
  all: { name: 'Erase all data', icon: 'trash', url: '/admin/wipe-all-data', phrase: 'ERASE ALL DATA', short: 'All CPM data, and also files, notifications, snapshots and history.', gone: [...CPM, 'Uploaded files', 'Notifications', 'Daily snapshots', 'Audit log'], stays: STAYS },
}

const list = (title, items, icon) => <section><h3>{title}</h3><ul>{items.map((x) => <li key={x}><Glyph name={icon} size={18} />{x}</li>)}</ul></section>

/** What each way of erasing deletes and what it leaves, before anybody asks for it. */
export const EraseCards = ({ onAsk }) => (
  <div className="adm-two adm-danger">
    {Object.entries(ERASE).map(([key, e]) => (
      <section key={key} className="adm-card" aria-label={e.name}>
        <header><span className="adm-tile is-bad"><Glyph name={e.icon} size={22} /></span><div><h2>{e.name}</h2><p>{e.short}</p></div></header>
        <div className="adm-gone">{list('Deleted', e.gone, 'close')}{list('Stays', e.stays, 'tick')}</div>
        <footer><span className="adm-hint">This cannot be undone.</span><Quiet bad aria-label={e.name} onClick={() => onAsk(key)}>Erase…</Quiet></footer>
      </section>
    ))}
  </div>
)

/** Asks for the typed phrase before anything is deleted. */
export function EraseSheet({ kind, onErased, onClose }) {
  const { say, fail } = useAdmin()
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const e = ERASE[kind]
  const erase = async () => {
    setBusy(true)
    try {
      const { data } = await api.post(e.url, { confirm: word.trim() })
      say(`Erased ${plural(data.total_deleted, 'record')}`)
      onErased()
      onClose()
    } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <Sheet label={e.name} onClose={onClose} foot={<><Go disabled={busy || word.trim() !== e.phrase} onClick={erase}>{busy ? 'Erasing' : e.name}</Go><Quiet disabled={busy} onClick={onClose}>Go back</Quiet></>}>
      <span className="adm-tile is-bad"><Glyph name="trash" size={28} /></span>
      <h2 className="adm-huge">{e.name}?</h2>
      <p className="adm-say">This cannot be undone.</p>
      <div className="adm-gone">{list('Deleted', e.gone, 'close')}{list('Stays', e.stays, 'tick')}</div>
      <Line big label={`Type ${e.phrase} to go on`} value={word} onChange={setWord} />
    </Sheet>
  )
}
