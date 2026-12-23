import { useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { detailMessage } from '../../../lib/apiError'
import { Go } from '../kit/parts'
import CpmReview from './CpmReview'
import MojriReview from './MojriReview'
import WorkReview from './WorkReview'
import { sendFile } from './files'

const KINDS = {
  cpm: { preview: '/admin/cpm/preview', View: CpmReview },
  work: { preview: '/data-import/batches', View: WorkReview },
  mojri: { preview: '/mojri/import/preview', View: MojriReview },
}

/** One place for every file: drop it, see what it brings, take it in. */
export default function DropCard({ onDone }) {
  const [file, setFile] = useState(null)
  const [read, setRead] = useState(null)
  const [refused, setRefused] = useState('')
  const [over, setOver] = useState(false)
  const input = useRef(null)
  const latest = useRef(null)
  const clear = () => { latest.current = null; setFile(null); setRead(null) }
  const take = async (next) => {
    if (!next) return
    latest.current = next
    setFile(next)
    setRead(null)
    setRefused('')
    try {
      const { kind } = await sendFile('/admin/files/recognise', next)
      const preview = await sendFile(KINDS[kind].preview, next)
      if (latest.current === next) setRead({ kind, preview })
    } catch (err) {
      if (latest.current !== next) return
      clear()
      setRefused(`${next.name}: ${detailMessage(err, 'The file could not be read.')}`)
    }
  }
  const View = read && KINDS[read.kind].View
  const busy = Boolean(file)
  return (
    <section className={`adm-card adm-drop${over ? ' is-over' : ''}${file ? ' is-full' : ''}`} aria-label="Bring in a file"
      onDragOver={(e) => { if (busy) return; e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (busy) return; e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]) }}>
      {!file && (
        <div className="adm-slide adm-empty">
          <span className="adm-tile is-large"><Glyph name="upload" size={36} /></span>
          <h2>Drop any file here</h2>
          <p>CPM, Mojri, drive tests, ICT or CRA letters. UEP sees which one it is, and shows you what changes before anything does.</p>
          <input ref={input} type="file" accept=".xlsx,.xls" hidden aria-label="File" onChange={(e) => { take(e.target.files[0]); e.target.value = '' }} />
          <Go onClick={() => input.current.click()}>Choose a file</Go>
          {refused && <p className="adm-warn" role="alert"><Glyph name="warning" size={20} />{refused}</p>}
        </div>
      )}
      {file && !read && <div className="adm-slide adm-empty" role="status"><span className="adm-reading" aria-hidden="true"><i /><i /><i /><i /></span><h2>Reading the file</h2><p>{file.name}</p></div>}
      {read && <View file={file} preview={read.preview} onCancel={clear} onDone={() => { clear(); onDone() }} />}
    </section>
  )
}
