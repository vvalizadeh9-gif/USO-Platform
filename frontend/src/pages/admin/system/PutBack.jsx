import { useEffect, useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAdmin } from '../kit/adminContext'
import { Go, Line, Quiet, Sheet } from '../kit/parts'
import { momentText } from '../kit/words'
import { formatBytes } from './healthModel'
import { sendCopy, startPutBack, stopPutBack } from './putBack'

const WORKING = ['checking', 'replacing']
export const isPuttingBack = (restore) => WORKING.includes(restore?.status)

const STEPS = [
  ['receiving', 'Send the file'],
  ['checking', 'Check every part of it, and keep a copy of UEP as it is now'],
  ['replacing', 'Replace everything. UEP does not answer for a moment'],
]

/** Where a copy that is being put back stands. */
function Progress({ status, sent }) {
  const at = STEPS.findIndex(([key]) => key === status)
  return (
    <ol className="adm-steps" aria-label="Progress">
      {STEPS.map(([key, words], i) => (
        <li key={key} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} aria-current={i === at ? 'step' : undefined}>
          <i>{i < at ? <Glyph name="tick" size={16} /> : i + 1}</i>
          <span>{words}{key === 'receiving' && i === at && <progress value={sent} max={1} aria-label="Sent" />}</span>
        </li>
      ))}
    </ol>
  )
}

function PutBackSheet({ file, page, onClose, reload }) {
  const { fail } = useAdmin()
  const [password, setPassword] = useState('')
  const [word, setWord] = useState('')
  const [sent, setSent] = useState(null)
  const [id, setId] = useState(null)
  const working = sent !== null || isPuttingBack(page.restore)
  const go = async () => {
    setSent(0)
    try {
      const number = id ?? await sendCopy(file, page.restore_part_bytes, setSent)
      setId(number)
      await startPutBack(number, password, word.trim())
      await reload()
      onClose()
    } catch (err) { fail(err) }
    setSent(null)
  }
  const close = () => { if (working) return; if (id) stopPutBack().catch(() => {}); onClose() }
  return (
    <Sheet label="Put a copy back" onClose={close} foot={<><Go disabled={working || !password || word.trim() !== page.restore_phrase} onClick={go}>{working ? 'Sending the file' : 'Replace everything'}</Go><Quiet disabled={working} onClick={close}>Go back</Quiet></>}>
      <span className="adm-tile is-bad"><Glyph name="renew" size={28} /></span>
      <h2 className="adm-huge">Replace everything in UEP with this copy?</h2>
      <p className="adm-say">{file.name}, {formatBytes(file.size)}</p>
      {working ? <Progress status="receiving" sent={sent ?? 0} /> : (
        <>
          <ul className="adm-notes">
            <li>Everything entered after the copy was made goes away.</li>
            <li>Users sign in again, with the passwords they had then.</li>
            <li>If anything in the file is wrong, nothing changes.</li>
          </ul>
          <Line label="Password of the copy" type="password" autoComplete="off" value={password} onChange={setPassword} />
          <Line big label={`Type ${page.restore_phrase} to go on`} value={word} onChange={setWord} />
        </>
      )}
    </Sheet>
  )
}

/** The way back: choose a downloaded copy, and UEP becomes what it was then. */
export default function PutBack({ page, reload }) {
  const input = useRef(null)
  const [file, setFile] = useState(null)
  const { restore } = page
  const busy = isPuttingBack(restore)
  // While everything is replaced the server may not answer; ask again quietly.
  useEffect(() => {
    if (!busy) return undefined
    const timer = setInterval(reload, 2000)
    return () => clearInterval(timer)
  }, [busy, reload])
  return (
    <section className="adm-card adm-putback" aria-label="Put a copy back">
      <h2>Put a copy back</h2>
      {busy ? <Progress status={restore.status} /> : (
        <>
          <p>If something went badly wrong, choose a file you downloaded. UEP becomes exactly what it was at that moment.</p>
          {restore?.status === 'done' && <p className="adm-told is-good"><Glyph name="tick" size={18} />UEP is now the copy of {momentText(restore.copy_of)}.</p>}
          {restore?.status === 'failed' && <p className="adm-told is-bad" role="alert"><Glyph name="warning" size={18} />{restore.message}</p>}
          <input ref={input} type="file" accept=".uepcopy" hidden aria-label="Copy of UEP" onChange={(e) => { setFile(e.target.files[0] ?? null); e.target.value = '' }} />
          <footer><Quiet disabled={!page.available} onClick={() => input.current.click()}>Choose a file…</Quiet></footer>
        </>
      )}
      {file && <PutBackSheet file={file} page={page} reload={reload} onClose={() => setFile(null)} />}
    </section>
  )
}
