import { useEffect, useState } from 'react'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useReads } from '../../../lib/useReads'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Go, Link, Quiet, Sheet } from '../kit/parts'
import { dayText, momentText, plural, timeText } from '../kit/words'
import PasswordField from '../people/PasswordField'
import { MIN_PASSWORD } from '../people/newPassword'
import { formatBytes } from './healthModel'
import PutBack from './PutBack'

const URL = '/admin/backup-files'
const ASK_AGAIN_MS = 2000
const DAY = 86400000

const upper = (text) => text.replace(/^./, (c) => c.toUpperCase())
const lower = (text) => text.replace(/^[TY]/, (c) => c.toLowerCase())
/** Started days that are left: 6 days and an hour is 7. */
export const daysLeft = (until, now = Date.now()) => Math.max(0, Math.ceil((new Date(until) - now) / DAY))
/** A plain link, so that the browser itself saves the file: it may be many gigabytes. */
export const downloadLink = (id) => `${api.defaults.baseURL}${URL}/${id}/download`

function PasswordSheet({ first, onClose, onSaved }) {
  const { say, fail } = useAdmin()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await api.put(`${URL}/password`, { password }); say('Password saved'); await onSaved(); onClose() } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <Sheet label="Password of the copies" onClose={onClose} foot={<><Go disabled={busy || password.length < MIN_PASSWORD} onClick={save}>I wrote it down, save it</Go><Quiet onClick={onClose}>Go back</Quiet></>}>
      <h2 className="adm-huge">{first ? 'Choose the password of the copies' : 'Change the password of the copies'}</h2>
      <p className="adm-say">The file has all data of UEP, so it is locked. {first ? 'You need this password only to put a copy back.' : 'Files made before today keep the old password.'}</p>
      <PasswordField label="Password" value={password} onChange={setPassword} />
      <p className="adm-warn"><Glyph name="key" size={18} />Keep it in your password manager. UEP does not know it, and without it nobody can open the file.</p>
    </Sheet>
  )
}

const Busy = ({ label }) => <span className="adm-busy" role="status" aria-label={label}><i /><i /><i /></span>

/** The newest copy, large, with the one thing to do: download it. */
function Newest({ file, page, reload, onPassword }) {
  const { fail } = useAdmin()
  const make = async () => { try { await api.post(URL); await reload() } catch (err) { fail(err) } }
  if (!page.available) return <section className="adm-card adm-newest"><h2>Weekly copy</h2><p>This server cannot make copies yet. Ask IT to deploy the newest version.</p></section>
  if (!page.password) {
    return (
      <section className="adm-card adm-newest" aria-label="Weekly copy">
        <h2>Weekly copy</h2>
        <strong>Not started yet</strong>
        <p>Every week UEP can make a copy of everything for you to download. Choose the password that locks it, and the first one comes within an hour.</p>
        <footer><Go onClick={onPassword}>Choose the password</Go></footer>
      </section>
    )
  }
  const making = page.files[0]?.status === 'making'
  const failed = page.files[0]?.status === 'failed'
  return (
    <section className="adm-card adm-newest" aria-label="Newest copy">
      <h2>Newest copy</h2>
      <strong>{file ? `${dayText(file.made_at)}, ${timeText(file.made_at)}` : 'No copy yet'}</strong>
      {file
        ? <p>Everything in UEP: sites, villages, all work, users, history, and {plural(file.documents, 'uploaded file')}. {formatBytes(file.size_bytes)}.</p>
        : <p>UEP makes the first one within an hour. Or make it now.</p>}
      {file?.missing > 0 && <p className="adm-told is-bad"><Glyph name="warning" size={18} />{plural(file.missing, 'uploaded file')} of that day {file.missing === 1 ? 'is' : 'are'} no longer in UEP, so not in this download.</p>}
      {failed && <p className="adm-told is-bad" role="alert"><Glyph name="warning" size={18} />The last try did not work. UEP tries again every hour.</p>}
      <footer>
        {file && <a className="adm-go" href={downloadLink(file.id)} download={file.filename} onClick={() => setTimeout(reload, ASK_AGAIN_MS)}><Glyph name="download" size={18} />Download</a>}
        {making ? <Busy label="Making a copy" /> : <Quiet onClick={make}>Make a copy now</Quiet>}
      </footer>
      <small>UEP makes one every {page.every}, and you can make one before a risky change.</small>
      <small>{file && (file.downloaded_at ? `Downloaded ${lower(momentText(file.downloaded_at))}. ` : 'Not downloaded yet. ')}<Link onClick={onPassword}>Change the password</Link></small>
    </section>
  )
}

function Older({ files, reload, days }) {
  const { say, fail } = useAdmin()
  const remove = async (file) => { try { await api.delete(`${URL}/${file.id}`); say('Copy deleted') } catch (err) { fail(err) } await reload() }
  return (
    <section className="adm-card adm-files" aria-label="Earlier copies">
      <h2>Earlier copies</h2>
      <p>UEP deletes each one after {plural(days, 'day')}. The ones on your computer stay.</p>
      {files.length === 0 ? <p className="adm-hint">None yet.</p> : (
        <ol>{files.map((f) => (
          <li key={f.id}>
            <span><b>{upper(momentText(f.made_at))}</b><small>{[formatBytes(f.size_bytes), f.made_by && `made by ${f.made_by}`, f.downloaded_at ? 'downloaded' : 'not downloaded', daysLeft(f.expires_at) === 1 ? 'last day' : `${daysLeft(f.expires_at)} days left`].filter(Boolean).join(', ')}</small></span>
            <span><Link bad aria-label={`Delete the copy of ${momentText(f.made_at)}`} onClick={() => remove(f)}>Delete</Link><a className="adm-quiet" href={downloadLink(f.id)} download={f.filename} aria-label={`Download the copy of ${momentText(f.made_at)}`}>Download</a></span>
          </li>
        ))}</ol>
      )}
    </section>
  )
}

/** Admin > System > Backup: the weekly copy of everything, and the way back (UEP-98). */
export default function BackupFiles() {
  const { data, error, reload } = useReads([{ url: URL }])
  const [asking, setAsking] = useState(false)
  const page = data?.[0]
  const making = page?.files[0]?.status === 'making'
  useEffect(() => {
    if (!making) return undefined
    const timer = setInterval(reload, ASK_AGAIN_MS)
    return () => clearInterval(timer)
  }, [making, reload])
  if (!page) return <PageWait error={error} onRetry={reload} />
  const ready = page.files.filter((f) => f.status === 'ready')
  return (
    <div className="adm-two adm-backups">
      <Newest file={ready[0]} page={page} reload={reload} onPassword={() => setAsking(true)} />
      <div className="adm-side">
        <Older files={ready.slice(1)} reload={reload} days={page.keep_days} />
        <PutBack page={page} reload={reload} />
      </div>
      {asking && <PasswordSheet first={!page.password} onSaved={reload} onClose={() => setAsking(false)} />}
    </div>
  )
}
