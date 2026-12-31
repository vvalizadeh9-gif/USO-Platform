import { useCallback, useEffect, useMemo, useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import AskDialog from '../../../components/work-kit/AskDialog'
import { TextField } from '../../../components/work-kit/Field'
import GlidingTabs from '../../../components/work-kit/GlidingTabs'
import { useToast } from '../../../context/ToastContext'
import { plural } from '../explorerModel'
import { fetchCorrection, saveCorrection } from '../api'
import { provinceName } from '../../../lib/provinceNames'
import { blankDraft, changesOf, problemsOf, wireOf } from './correctModel'
import { PARTS, REASONS } from './fields'
import { AnswerPart, DriveTestPart, SitePart, VillagePart } from './parts'
import useUploads from './uploads'
import '../../../styles/work-kit.css'
import '../../../styles/dt-app.css'
import '../../../styles/correct.css'

const said = (error) => error?.response?.data?.detail?.message
const inEnglish = (lists) => ({ ...lists, provinces: lists.provinces.map((p) => ({ ...p, label: provinceName(p.value) })) })

function useRecord(ids) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const key = ids.join()
  useEffect(() => {
    let live = true
    fetchCorrection(key).then((data) => live && setState({ status: 'ready', ...data, lists: inEnglish(data.lists) })).catch((e) => live && setState({ status: 'error', why: said(e) }))
    return () => { live = false }
  }, [key, attempt])
  return { ...state, retry: () => setAttempt((n) => n + 1) }
}

/** The changes as lines; the same change of many sites is one line. */
function linesOf(changes) {
  const lines = new Map()
  for (const c of changes) {
    const name = c.name.split(',')[0], key = `${name}|${c.from}|${c.to}`
    lines.set(key, { name: lines.has(key) ? name : c.name, from: c.from, to: c.to, n: (lines.get(key)?.n ?? 0) + 1 })
  }
  return [...lines.values()]
}

/** Only once something is changed: what changes, why, and the save. */
function End({ lines, reason, onReason, error, problem, busy, onDrop, onSave }) {
  return (
    <div className="ik-page cr-part cr-end">
      <h3>{plural(lines.length, 'change')}</h3>
      {lines.length > 0 && (
        <ul className="cr-changes" tabIndex={0} aria-label="What changes">
          {lines.map((l) => <li key={`${l.name}${l.from}${l.to}`}><b>{l.name}</b><span><s dir="auto">{l.from}</s> to <em dir="auto">{l.to}</em></span>{l.n > 1 && <small>{l.n} times</small>}</li>)}
        </ul>
      )}
      <TextField label="Why is it modified?" value={reason} dir="auto" placeholder="Stays in the history with your name" maxLength={500} error={error} onChange={onReason} />
      {!reason && <div className="cr-why" role="group" aria-label="Common reasons">{REASONS.map((r) => <button key={r} type="button" onClick={() => onReason(r)}>{r}</button>)}</div>}
      <div className="cr-foot">
        <p role="status" className={problem ? 'is-bad' : ''}>{problem ?? 'Counts at once'}</p>
        <button type="button" className="ik-second-button" disabled={busy} onClick={onDrop}>Cancel</button>
        <button type="button" className="ik-main-button" disabled={busy} onClick={onSave}>{busy ? 'Saving' : 'Save changes'}</button>
      </div>
    </div>
  )
}

/**
 * Correct record: a PM (every site) or a coordinator (own provinces) puts any
 * value right: the drive test, ICT, CRA, and what came from the CPM file. For
 * one site, or for many together. Every value reads first; a press opens it. It counts at once; the reason and the old
 * values stay in the site history, and a CPM file does not undo it.
 */
export default function CorrectPanel({ ids, village, part: first = 'dt', onClose, onSaved }) {
  const toast = useToast()
  const { status, why, sites, lists, retry } = useRecord(ids)
  const [part, setPart] = useState(first)
  const [draft, setDraft] = useState(blankDraft)
  const [at, setAt] = useState(village)
  const [tried, setTried] = useState(0)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const changes = useMemo(() => (sites ? changesOf(sites, draft, lists) : []), [sites, draft, lists])
  const problems = useMemo(() => (sites ? problemsOf(sites, draft) : {}), [sites, draft])
  const many = ids.length > 1, one = many ? null : sites?.[0]
  const errors = (tried && problems[part]) || {}
  const put = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const files = useUploads(draft.uploads, useCallback((change) => setDraft((d) => ({ ...d, uploads: change(d.uploads) })), []))
  const onGone = (key, gone) => setDraft((d) => ({ ...d, gone: gone ? [...d.gone, key] : d.gone.filter((k) => k !== key) }))
  const noReason = tried && !draft.reason.trim()
  const mayClose = () => {
    if (!changes.length && !draft.uploads.length && !draft.reason.trim()) return true
    setAsking(true)
    return false
  }

  // What is missing comes into view, also on a short screen.
  useEffect(() => {
    if (tried) document.querySelector(".is-correct .cr-fields :is([aria-invalid='true'], .is-wrong, .wk-wrong)")?.scrollIntoView?.({ block: 'center' })
  }, [tried])

  const save = async () => {
    const wrong = Object.keys(problems)[0]
    if (wrong || !changes.length || !draft.reason.trim()) {
      setTried((n) => n + 1)
      if (wrong) setPart(wrong)
      return
    }
    setBusy(true)
    try {
      await saveCorrection({ changes: wireOf(changes), reason: draft.reason.trim() })
      toast.success(many ? `${plural(new Set(changes.map((c) => c.site)).size, 'site')} modified` : `${one.code} modified`)
      onSaved()
    } catch (e) {
      setBusy(false)
      toast.error('Nothing was saved', said(e) ?? 'Check your connection, then try again.')
    }
  }
  const counts = Object.fromEntries(PARTS.map((p) => [p.value, changes.filter((c) => c.part === p.value || (p.value === 'dt' && c.part === 'report')).length]))
  const tabs = PARTS.filter((p) => !many || p.value !== 'village').map((p) => ({ value: p.value,
    label: <>{p.label}{counts[p.value] > 0 && <i className="cr-dot" role="img" aria-label="changed" />}</> }))
  const props = { sites, one, draft, put, lists, errors, files, onGone }
  return (
    <>
      <DetailsDrawer onClose={onClose} mayClose={mayClose} className="xp-panel is-correct" path={[{ key: 'correct', name: 'Modify record' }]}
        summary={many ? `${ids.length} sites. What you leave empty stays as it is.` : one ? `${one.code}, ${plural(one.villages.length, 'village')}` : ''}
        top={sites && <div className="ik-page cr-part cr-tabs"><GlidingTabs look="line" label="Part of the record" value={part} onChange={setPart} options={tabs} /></div>}
        bottom={sites && (changes.length > 0 || draft.uploads.length > 0) && (
          <End lines={linesOf(changes)} reason={draft.reason} onReason={(reason) => put({ reason })} error={noReason ? 'Write why it is modified.' : ''}
            problem={!tried ? null : Object.keys(problems).length ? 'Something is missing' : changes.length ? null : 'Nothing is changed yet'} busy={busy} onDrop={() => mayClose() && onClose()} onSave={save} />
        )}>
        {status === 'error' && (why ? <p role="alert">{why}</p> : <InsightsFailed what="The record" onRetry={retry} />)}
        {status === 'loading' && <p role="status">Loading the record</p>}
        {status === 'ready' && (
          <div key={part} className="ik-page cr-part cr-fields">
            {part === 'dt' && <DriveTestPart {...props} />}
            {(part === 'ict' || part === 'cra') && <AnswerPart {...props} part={part} />}
            {part === 'site' && <SitePart {...props} />}
            {part === 'village' && <VillagePart {...props} at={at} onAt={setAt} />}
          </div>
        )}
      </DetailsDrawer>
      {asking && <AskDialog title="Leave without saving?" text="Your changes are lost." yes="Leave" no="Stay" onYes={onClose} onNo={() => setAsking(false)} />}
    </>
  )
}
