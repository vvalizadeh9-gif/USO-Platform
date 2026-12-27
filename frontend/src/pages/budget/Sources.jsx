import { useState } from 'react'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import DropCard from '../admin/data/DropCard'
import { BUDGET_FILES } from '../admin/data/budgetFiles'
import { getFile } from '../admin/data/files'
import useIntake from '../admin/data/useIntake'
import AdminMessages from '../admin/kit/AdminMessages'
import { useAdmin } from '../admin/kit/adminContext'
import { Go, Link, Quiet, Sheet } from '../admin/kit/parts'
import { dayText, plural } from '../admin/kit/words'
import { useFetch } from '../drivetest/dashboard/hooks'
import { SEEN, count, inT } from './model'

const NO_PARAMS = {}
const lookOf = (key) => BUDGET_FILES.find((b) => b.key === key)

/** Two ways to get the same template: empty, or with the rows in use. */
function TemplateSheet({ source, onClose }) {
  const { fail } = useAdmin()
  const { url, file, note } = lookOf(source.source)
  const get = (current) => getFile(url, file, { current }).then(onClose, fail)
  return (
    <Sheet label={`${source.name} template`} onClose={onClose}
      foot={<>{source.current ? <Go onClick={() => get(1)}>With the rows in use</Go> : <Go onClick={() => get(0)}>Download</Go>}{source.current && <Quiet onClick={() => get(0)}>Empty</Quiet>}</>}>
      <h2 className="adm-huge">{source.name} template</h2>
      <p className="adm-say">{note}. Every amount is in rial. A new file takes the place of the old one, so {source.current ? 'take the one with the rows in use and add to it.' : 'fill in every row.'}</p>
    </Sheet>
  )
}

/** Every file of one source. Taking out the one in use brings the one before it back. */
function HistorySheet({ source, edits, onClose, onOut }) {
  const { say, fail } = useAdmin()
  const [asked, setAsked] = useState(null)
  const [busy, setBusy] = useState(false)
  const next = source.files.find((f) => !f.taken_out && f.id !== asked)
  // The button goes away with the question, so the panel takes the focus back.
  const cancel = (e) => { e.currentTarget.closest('[role="dialog"]').focus(); setAsked(null) }
  const takeOut = async () => {
    setBusy(true)
    try {
      await api.post(`/budget/files/${asked}/take-out`)
      say('Taken out')
      onOut()
      onClose()
    } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <Sheet label={`${source.name}, files`} onClose={onClose}
      foot={asked && <><Go autoFocus disabled={busy} onClick={takeOut}>Take it out</Go><Quiet onClick={cancel}>Cancel</Quiet></>}>
      <h2 className="adm-huge">{source.name}</h2>
      {asked && <p className="adm-warn" role="alert"><Glyph name="warning" size={20} />{next ? `UEP goes back to ${next.filename}: ${next.summary}.` : 'UEP then has no file for this.'}</p>}
      <ol className="bu-history">
        {source.files.map((f) => (
          <li key={f.id} className={f.taken_out ? 'is-out' : ''}>
            <span><b>{f.summary}</b><small>{[f.filename, dayText(f.at), f.by].filter(Boolean).join(' · ')}</small></span>
            {f.taken_out && <em>Taken out</em>}
            {f.id === source.current?.id && <em className="is-now">In use</em>}
            <Link onClick={() => getFile(`/budget/files/${f.id}`, f.filename).catch(fail)}>File</Link>
            {edits && f.id === source.current?.id && !asked && <Link bad onClick={() => setAsked(f.id)}>Take out</Link>}
          </li>
        ))}
      </ol>
    </Sheet>
  )
}

function SourceRow({ source, onTemplate, onHistory }) {
  const { current, files, name } = source
  const { icon, note } = lookOf(source.source)
  return (
    <li>
      <span className={`adm-tile${current ? ' is-good' : ''}`}><Glyph name={current ? 'approved' : icon} size={26} /></span>
      <span><b>{name}</b>{current ? <><strong>{current.summary}</strong><small>{[dayText(current.at), current.by].filter(Boolean).join(' · ')}</small></> : <><strong>No file yet</strong><small>{note}</small></>}</span>
      <span className="bu-acts">
        <Quiet aria-label={`${name} template`} onClick={onTemplate}><Glyph name="download" size={18} />Template</Quiet>
        <Quiet aria-label={`${name} files`} disabled={!files.length} onClick={onHistory}><Glyph name="history" size={18} />{files.length ? plural(files.length, 'file') : 'No files'}</Quiet>
      </span>
    </li>
  )
}

/** What does not count, or counts with a doubt; every site is in the Excel file of the page. */
function ToCheck({ items }) {
  if (!items.length) return null
  return (
    <div className="bu-doubt">
      <b>To check</b>
      <ul>{items.map((t) => <li key={t.what}><span>{t.what}</span><b>{count(t.count)}</b><small>{t.amount >= SEEN && `${inT(t.amount)} T`}</small></li>)}</ul>
      <small>Every site is on the last sheet of the Excel export.</small>
    </div>
  )
}

/** The Excel files behind the budget, and the place to bring in a new one. */
export default function Sources({ toCheck, onChanged }) {
  const { user } = useAuth()
  const { data, error, reload } = useFetch('/budget/sources', NO_PARAMS)
  const [open, setOpen] = useState(null)
  const edits = can(user, FEATURE.BUDGET_SOURCES, 'edit')
  const changed = () => { reload(); onChanged() }
  const drop = useIntake({ only: 'budget', onDone: changed })
  if (error) return <InsightsFailed onRetry={reload} what="The list of files" />
  if (!data) return <p className="sr-only" role="status">Loading the files</p>
  const source = open && data.find((s) => s.source === open.source), close = () => setOpen(null)
  return (
    <AdminMessages>
      <div className={`adm-app bu-sources${edits ? '' : ' is-alone'}`}>
        <section className="adm-card bu-list" aria-label="Files in use">
          <h2>Files in use</h2>
          <ul>{data.map((s) => <SourceRow key={s.source} source={s} onTemplate={() => setOpen({ source: s.source, what: 'template' })} onHistory={() => setOpen({ source: s.source, what: 'history' })} />)}</ul>
          <ToCheck items={toCheck} />
          <p className="bu-own"><Glyph name="tick" size={18} />Sites, on-air dates, drive tests and approvals come from UEP itself.</p>
        </section>
        {edits && <DropCard intake={drop} title="Drop a budget file here">Allocated budget, price book, extra costs or the sites ICT has depreciated. UEP sees which one it is, and shows you what changes before anything does.</DropCard>}
      </div>
      {source && (open.what === 'template'
        ? <TemplateSheet source={source} onClose={close} />
        : <HistorySheet source={source} edits={edits} onClose={close} onOut={changed} />)}
    </AdminMessages>
  )
}
