import { Reorder, motion, useDragControls } from 'framer-motion'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import { forgetReasons } from '../../lib/reasons'
import { useReads } from '../../lib/useReads'
import AdminPage, { PageWait } from './kit/AdminPage'
import { useAdmin } from './kit/adminContext'
import { Go, NameInPlace, Pick, Quiet, Sheet, Switch } from './kit/parts'
import { plural } from './kit/words'

/** Four lists people pick from. The first two bring an owner who recovers
 * the village; a return may ask for a note as well. */
const KINDS = [
  { value: 'ict', label: 'ICT rejection', asks: 'ICT rejected this village', press: 'Save', authority: 'ICT' },
  { value: 'cra', label: 'CRA rejection', asks: 'CRA rejected this village', press: 'Save', authority: 'CRA' },
  { value: 'drive-test', label: 'Drive test sent back', asks: 'Send this drive test back', press: 'Send back', api: '/admin/reasons/dt-send-back' },
  { value: 'validation', label: 'Validation return', asks: 'Return this filing', press: 'Return', api: '/admin/reasons/validation-return', notes: true },
]
const CATEGORIES = '/admin/rejection-categories'
const MAX_LABEL = { owned: 60, plain: 80 }
const LIFTED = { scale: 1.01, boxShadow: 'var(--uep-hm-shadow)' }

function Reason({ r, place, count, most, kind, owners, canEdit, onMove, onEdit, onOwner }) {
  const drag = useDragControls()
  const owned = Boolean(kind.authority)
  const key = (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (step) { e.preventDefault(); onMove(place, step) }
  }
  return (
    <Reorder.Item value={r.id} dragListener={false} dragControls={drag} className={r.active ? '' : 'is-off'} whileDrag={LIFTED}>
      {canEdit && <button type="button" className="adm-grip" aria-label={`Move ${r.label}. Now ${place + 1} of ${count}. Use the up and down keys`} onPointerDown={(e) => drag.start(e)} onKeyDown={key}><i /><i /><i /></button>}
      <NameInPlace label="Reason" value={r.label} disabled={!canEdit} max={owned ? MAX_LABEL.owned : MAX_LABEL.plain} onSave={(label) => onEdit(r, { label }, `Now called ${label}`)} />
      {owned && (
        <>
          <span className="adm-bar" title={`${plural(r.open_cases, 'village')} open now`}><motion.i initial={{ width: 0 }} animate={{ width: `${(r.open_cases / most) * 100}%` }} transition={{ duration: .7 }} /></span>
          <b className="adm-open">{r.open_cases}</b>
          <Pick label={`Who gets ${r.label}`} value={r.basket_role} empty="Picked each time" options={owners} disabled={!canEdit} onChange={(role) => onOwner(r, role)} />
        </>
      )}
      {kind.notes && <label className="adm-tick"><input type="checkbox" checked={r.needs_note} disabled={!canEdit} onChange={(e) => onEdit(r, { needs_note: e.target.checked }, `${r.label} ${e.target.checked ? 'asks' : 'does not ask'} for a note`)} />Asks for a note</label>}
      <Switch label={`${r.label} in use`} on={r.active} disabled={!canEdit} onChange={(active) => onEdit(r, { active }, active ? `${r.label} is in use` : `${r.label} is off`)} />
    </Reorder.Item>
  )
}

/** The reasons of one kind, in their order, beside the list as people see it. */
function ReasonList({ kind }) {
  const { user } = useAuth()
  const { say, fail } = useAdmin()
  const url = kind.api ?? CATEGORIES
  const { data, error, reload } = useReads([{ url }])
  const [text, setText] = useState('')
  const [order, setOrder] = useState(null)
  const [moving, setMoving] = useState(null)
  if (!data) return <PageWait error={error} onRetry={reload} />

  const canEdit = can(user, F.REASONS, 'edit')
  const saved = kind.authority ? data[0].categories.filter((c) => c.authority === kind.authority) : data[0]
  const owners = kind.authority ? data[0].owners.map((o) => [o.role, o.name]) : []
  const now = saved.map((r) => r.id)
  const ids = order ?? now
  const rows = ids.map((id) => saved.find((r) => r.id === id)).filter(Boolean)
  const most = Math.max(...rows.map((r) => r.open_cases ?? 0), 1)

  const run = async (work, said, undo) => {
    try { await work(); say(said, undo && (async () => { await undo(); await again() })) } catch (err) { fail(err) }
    await again()
  }
  const again = async () => { forgetReasons(); await reload(); setOrder(null) }
  const patch = (id, change) => api.patch(`${url}/${id}`, change)
  const edit = (r, change, said) => {
    const was = Object.fromEntries(Object.keys(change).map((key) => [key, r[key]]))
    return run(() => patch(r.id, change), said, () => patch(r.id, was))
  }
  /** The places stay; the reasons move between them. */
  const place = async (list) => {
    const places = saved.map((r) => r.sort).sort((a, b) => a - b)
    const distinct = new Set(places).size === places.length
    for (const [i, id] of list.entries()) {
      const sort = distinct ? places[i] : (i + 1) * 10
      if (saved.find((r) => r.id === id).sort !== sort) await patch(id, { sort })
    }
  }
  const keep = (next) => {
    if (next.join() === now.join()) { setOrder(null); return }
    setOrder(next)
    run(() => place(next), 'New order saved')
  }
  const move = (i, step) => {
    const j = i + step
    if (j < 0 || j >= ids.length) return
    const next = [...ids];
    [next[i], next[j]] = [next[j], next[i]]
    keep(next)
  }
  // Open villages move with their reason, so that is asked first.
  const own = (r, role) => {
    const name = owners.find(([key]) => key === role)[1]
    if (r.open_cases) setMoving({ r, role, name })
    else run(() => patch(r.id, { basket_role: role }), `${name} gets ${r.label}`)
  }
  const add = (e) => {
    e.preventDefault()
    const label = text.trim()
    if (!label) return
    setText('')
    run(() => api.post(url, kind.authority ? { authority: kind.authority, label, basket_role: owners[0][0] } : { label }), `${label} is added`)
  }
  return (
    <div className="adm-place adm-reasons">
      <section className="adm-card" aria-label={kind.label}>
        <div className="adm-reason-head" aria-hidden="true"><span>Reason</span>{kind.authority && <><span>Villages open</span><span>Goes to</span></>}<span>In use</span></div>
        <Reorder.Group axis="y" values={ids} onReorder={setOrder} onPointerUp={() => order && keep(order)} className="adm-order">
          {rows.map((r, i) => <Reason key={r.id} r={r} place={i} count={rows.length} most={most} kind={kind} owners={owners} canEdit={canEdit} onMove={move} onEdit={edit} onOwner={own} />)}
        </Reorder.Group>
        {canEdit && <form className="adm-add" onSubmit={add}><Glyph name="plus" size={20} /><input aria-label="New reason" placeholder="Add a reason" value={text} maxLength={kind.authority ? MAX_LABEL.owned : MAX_LABEL.plain} onChange={(e) => setText(e.target.value)} /><Quiet type="submit" disabled={!text.trim()}>Add</Quiet></form>}
      </section>
      <aside aria-label="How people see it">
        <p className="adm-hint">How people see it</p>
        <div className="adm-mock"><h3>{kind.asks}</h3><small>Why?</small><ul>{rows.filter((r) => r.active).map((r) => <motion.li layout key={r.id}><i />{r.label}</motion.li>)}</ul><em>{kind.press}</em></div>
      </aside>
      {moving && <MoveSheet {...moving} onClose={() => setMoving(null)} onMove={() => { setMoving(null); run(() => patch(moving.r.id, { basket_role: moving.role, confirm_move: true }), `${moving.name} gets ${moving.r.label}`) }} />}
    </div>
  )
}

function MoveSheet({ r, name, onMove, onClose }) {
  const label = `Move ${plural(r.open_cases, 'village')} to ${name}?`
  return (
    <Sheet label={label} onClose={onClose} foot={<><Go onClick={onMove}>Move them</Go><Quiet onClick={onClose}>Cancel</Quiet></>}>
      <h2 className="adm-huge">{label}</h2>
      <p className="adm-say">They are open now with the reason {r.label}. A village whose owner a person chose stays where it is.</p>
    </Sheet>
  )
}

/** Admin > Reasons: the lists people pick a reason from. */
export default function Reasons() {
  const [params, setParams] = useSearchParams()
  const kind = KINDS.find((k) => k.value === params.get('kind')) ?? KINDS[0]
  return (
    <AdminPage title="Reasons" switcher={<WordSwitch label="Reasons for" options={KINDS} value={kind.value} onChange={(value) => setParams({ kind: value })} />}>
      <ReasonList key={kind.value} kind={kind} />
    </AdminPage>
  )
}
