import { useEffect, useState } from 'react'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useReads } from '../../../lib/useReads'
import { getFile } from '../data/files'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Go, Link, Quiet, Sheet } from '../kit/parts'
import { dayText, momentText, plural } from '../kit/words'
import PasswordField from '../people/PasswordField'
import { MIN_PASSWORD } from '../people/newPassword'
import { formatBytes } from './healthModel'

const URL = '/admin/backup-files'
const ASK_AGAIN_MS = 2000
const DAY = 86400000
const IN_IT = ['Sites, villages and all work', 'Letters, acceptances and plans', 'Users, access and settings', 'The whole history']

const upper = (text) => text.replace(/^./, (c) => c.toUpperCase())
/** Started days that are left: 6 days and an hour is 7. */
export const daysLeft = (until, now = Date.now()) => Math.max(0, Math.ceil((new Date(until) - now) / DAY))

/** The week of a file, a bar for each day; the days that are left are lit. */
function Week({ left, days }) {
  return <span className="adm-week" aria-hidden="true">{Array.from({ length: days }, (_, i) => <i key={i} className={i < left ? 'is-on' : ''} />)}</span>
}

function Make({ data, busy, onMake }) {
  const [password, setPassword] = useState('')
  const { count, bytes } = data.documents
  const make = () => onMake(password).then((ok) => { if (ok) setPassword('') })
  return (
    <section className="adm-card adm-backup" aria-label="Make a backup file">
      <h2>Make a backup file</h2>
      <p>Everything in UEP at this moment, in one locked file.</p>
      <div className="adm-gone">
        <section><h3>In it</h3><ul>{IN_IT.map((x) => <li key={x}><Glyph name="tick" size={18} />{x}</li>)}</ul></section>
        <section><h3>Not in it</h3><ul><li><Glyph name="close" size={18} />Uploaded documents{count > 0 && ` (${count.toLocaleString('en-US')}, ${formatBytes(bytes)})`}</li></ul></section>
      </div>
      <PasswordField label="Password of the file" value={password} onChange={setPassword} />
      <p className="adm-warn"><Glyph name="key" size={18} />Save this password. UEP does not keep it, and the file cannot be opened without it.</p>
      <footer><Go disabled={busy || !data.available || password.length < MIN_PASSWORD} onClick={make}>{busy ? 'Making the file' : 'Make the file'}</Go></footer>
      {!data.available && <p className="adm-hint">This server cannot make one yet. Ask IT to deploy the newest version.</p>}
    </section>
  )
}

function FileRow({ file, days, onGet, onDelete, getting }) {
  if (file.status === 'making') return <li><span><b>Making the file</b><small>Usually a minute or two. You can leave this page.</small></span><span className="adm-busy" role="status" aria-label="Making the file"><i /><i /><i /></span></li>
  if (file.status === 'failed') return <li className="is-bad"><span><b>The file could not be made</b><small>{upper(momentText(file.made_at))}. Try again. If it happens twice, tell IT.</small></span></li>
  const left = daysLeft(file.expires_at)
  return (
    <li>
      <span>
        <b>{upper(momentText(file.made_at))}</b>
        <small>{[file.made_by, formatBytes(file.size_bytes), file.downloaded_at ? `downloaded ${dayText(file.downloaded_at).replace(/^[TY]/, (c) => c.toLowerCase())}` : 'not downloaded yet'].filter(Boolean).join(', ')}</small>
        <span className="adm-left"><Week left={left} days={days} />{left === 1 ? 'Last day' : `${plural(left, 'day')} left`}<Link bad onClick={onDelete}>Delete now</Link></span>
      </span>
      <Go disabled={getting} onClick={onGet}><Glyph name="download" size={18} />{getting ? 'Downloading' : 'Download'}</Go>
    </li>
  )
}

/** A file with all data, to keep outside UEP. It can be downloaded for a week (UEP-98). */
export default function BackupFiles() {
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: URL }])
  const [getting, setGetting] = useState(null)
  const [asking, setAsking] = useState(null)
  const [starting, setStarting] = useState(false)
  const page = data?.[0]
  const making = page?.files.some((f) => f.status === 'making') ?? false
  useEffect(() => {
    if (!making) return undefined
    const timer = setInterval(reload, ASK_AGAIN_MS)
    return () => clearInterval(timer)
  }, [making, reload])
  if (!page) return <PageWait error={error} onRetry={reload} />

  const make = async (password) => {
    setStarting(true)
    try { await api.post(URL, { password }); await reload(); return true } catch (err) { fail(err); return false } finally { setStarting(false) }
  }
  const get = async (file) => {
    setGetting(file.id)
    try { await getFile(`${URL}/${file.id}/download`, file.filename); say('Downloaded. Keep the file and its password in two different safe places.') } catch (err) { fail(err) }
    await reload()
    setGetting(null)
  }
  const remove = async () => {
    try { await api.delete(`${URL}/${asking.id}`); say('Backup file deleted') } catch (err) { fail(err) }
    setAsking(null)
    await reload()
  }
  return (
    <div className="adm-two adm-backups">
      <Make data={page} busy={making || starting} onMake={make} />
      <section className="adm-card adm-files" aria-label="Ready to download">
        <h2>Ready to download</h2>
        <p>UEP deletes each file after {plural(page.keep_days, 'day')}. Only an Admin can download it, and every download is in the history.</p>
        {page.files.length === 0
          ? <p className="adm-hint adm-none">No file yet.</p>
          : <ol>{page.files.map((f) => <FileRow key={f.id} file={f} days={page.keep_days} getting={getting === f.id} onGet={() => get(f)} onDelete={() => setAsking(f)} />)}</ol>}
      </section>
      {asking && (
        <Sheet label="Delete the backup file?" onClose={() => setAsking(null)} foot={<><Go onClick={remove}>Delete it</Go><Quiet onClick={() => setAsking(null)}>Keep it</Quiet></>}>
          <h2 className="adm-huge">Delete this backup file?</h2>
          <p className="adm-say">{upper(momentText(asking.made_at))}, {formatBytes(asking.size_bytes)}. {asking.downloaded_at ? 'A copy that was downloaded stays where it is.' : 'Nobody downloaded it yet.'}</p>
        </Sheet>
      )}
    </div>
  )
}
