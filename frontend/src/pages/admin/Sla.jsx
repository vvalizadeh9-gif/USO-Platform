import { useMemo, useState } from 'react'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import CountUp from '../../components/work-kit/CountUp'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import AdminPage, { PageWait } from './kit/AdminPage'
import HistorySheet from './kit/HistorySheet'
import { useAdmin } from './kit/adminContext'
import { Quiet, SaveBar, Stepper, Switch } from './kit/parts'
import { plural } from './kit/words'
import { MONTH, STAGES, isRepair, layOut, monthOf, rowsOf, spanOf } from './sla/journey'

const API = '/admin/sla-policies'

const historyRows = (canEdit) => (changes) => changes.map((c) => ({
  key: c.change_id, at: c.at, who: c.by,
  did: `changed ${c.changes.map((s) => `${s.label} from ${s.old_days ?? 0} to ${plural(s.new_days, 'day')}`).join(', ')}`,
  undo: canEdit ? () => api.post(`${API}/revert/${c.change_id}`) : undefined,
}))

/** The journey as one line: every step as long as its days. The numbers
 * stand once, in the steps under it. */
function Line({ steps, hot, onHot, wasOf }) {
  const seg = (r) => (
    <em key={r.id} className={[r.lane === 'extra' && 'is-extra', hot === r.id && 'is-hot', !r.copy && r.days !== wasOf(r.id) && 'is-changed'].filter(Boolean).join(' ')} style={{ flexGrow: r.days }}
      title={`${r.name}: ${plural(r.days, 'day')}`} onPointerEnter={() => onHot(r.id)} onPointerLeave={() => onHot(null)} />
  )
  return (
    <div className="adm-sla-line" aria-hidden="true">
      {STAGES.filter((g) => g.id !== MONTH).map((g) => {
        const placed = steps.filter((r) => r.stage === g.id)
        const cra = placed.filter((r) => r.lane === 'cra')
        const days = spanOf(placed)
        return (
          <div key={g.id} style={{ flexGrow: days }}>
            <i>{placed.filter((r) => r.lane !== 'cra').map(seg)}</i>
            {cra.length > 0 && <i>{cra.map(seg)}</i>}
          </div>
        )
      })}
    </div>
  )
}

function Step({ row, was, hot, onHot, onChange, disabled, children }) {
  return (
    <li className={hot ? 'is-hot' : ''} onPointerEnter={() => onHot(row.id)} onPointerLeave={() => onHot(null)}>
      <span><b>{row.name}</b><small>{row.who}</small></span>
      {children}
      <Stepper label={row.name} value={row.days} was={was} onChange={onChange} disabled={disabled} />
    </li>
  )
}

function Journey({ saved, canEdit, reload }) {
  const { say, fail } = useAdmin()
  const [draft, setDraft] = useState({})
  const [on, setOn] = useState([])
  const [hot, setHot] = useState(null)
  const [busy, setBusy] = useState(false)

  const rows = saved.map((r) => ({ ...r, days: draft[r.id] ?? r.days }))
  const wasOf = (id) => saved.find((r) => r.id === id)?.days
  const changed = rows.filter((r) => r.days !== wasOf(r.id))
  const plain = layOut(rows).total
  const before = layOut(saved).total
  const { steps, total } = layOut(rows, on)
  // A site has one repair at a time.
  const flip = (r) => setOn(on.includes(r.id) ? on.filter((id) => id !== r.id) : [...on.filter((id) => !(isRepair(r.id) && isRepair(id))), r.id])

  const save = async () => {
    setBusy(true)
    try {
      const { data } = await api.put(API, { changes: changed.map((r) => ({ step_key: r.id, days: r.days, expected_days: wasOf(r.id) })) })
      setDraft({})
      say('The limits are saved', async () => { await api.post(`${API}/revert/${data.change_id}`); await reload() })
    } catch (err) { fail(err) }
    await reload()
    setBusy(false)
  }
  const step = (r, children) => <Step key={r.id} row={r} was={wasOf(r.id)} hot={hot === r.id} onHot={setHot} disabled={!canEdit || busy} onChange={(days) => setDraft({ ...draft, [r.id]: days })}>{children}</Step>
  return (
    <section className="adm-card adm-sla" aria-label="The journey">
      <header><p><b><CountUp value={total} /></b> days from on air to accepted{total === plain ? ', if every step takes all of its time' : `, ${total - plain} of them for what went wrong`}</p></header>
      <Line steps={steps} hot={hot} onHot={setHot} wasOf={wasOf} />
      <div className="adm-sla-stages">
        {STAGES.map((g) => {
          const lane = (name) => rows.filter((r) => r.stage === g.id && r.lane === name)
          const [extra, watch, cra] = [lane('extra'), lane('watch'), lane('cra')]
          const days = spanOf(g.id === MONTH ? monthOf(rows) : steps.filter((r) => r.stage === g.id))
          return (
            <section key={g.id} aria-label={g.name}>
              <header><h2>{g.name}</h2><small>{plural(days, 'day')}</small></header>
              <ul>{lane('main').map((r) => step(r))}</ul>
              {g.id === MONTH && <p className="adm-hint">Not part of a site’s journey.</p>}
              {cra.length > 0 && <><h3>At the same time</h3><ul>{cra.map((r) => step(r))}</ul></>}
              {extra.length > 0 && <><h3>If something goes wrong</h3><ul>{extra.map((r) => step(r, <Switch label={`Count ${r.name}`} on={on.includes(r.id)} onChange={() => flip(r)} />))}</ul></>}
              {watch.length > 0 && <><h3>Reminders, add no days</h3><ul>{watch.map((r) => step(r))}</ul></>}
            </section>
          )
        })}
      </div>
      {changed.length > 0 && <SaveBar busy={busy} onSave={save} onDiscard={() => setDraft({})}><b>{plural(changed.length, 'change')}</b>{plain !== before && ` A site gets ${plain} days, not ${before}.`}</SaveBar>}
    </section>
  )
}

/** Admin > SLA: how long every step may take, as one journey. */
export default function Sla() {
  const { user } = useAuth()
  const { data, error, reload } = useReads([{ url: API }])
  const [history, setHistory] = useState(false)
  const policies = data?.[0].rows
  const saved = useMemo(() => policies && rowsOf(policies), [policies])
  const canEdit = can(user, F.SLA_POLICIES, 'edit')
  return (
    <AdminPage title="SLA" filters={<Quiet onClick={() => setHistory(true)}><Glyph name="history" size={18} />History</Quiet>}>
      <div className="adm-place is-fit">{saved ? <Journey saved={saved} canEdit={canEdit} reload={reload} /> : <PageWait error={error} onRetry={reload} />}</div>
      {history && <HistorySheet title="SLA changes" url={`${API}/history`} rows={historyRows(canEdit)} onUndone={reload} onClose={() => setHistory(false)} />}
    </AdminPage>
  )
}
