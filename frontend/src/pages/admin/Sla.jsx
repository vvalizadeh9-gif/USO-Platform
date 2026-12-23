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
import { Link, Quiet, SaveBar, Switch } from './kit/parts'
import { plural } from './kit/words'
import Bar from './sla/Bar'
import { MONTH, STAGES, isRepair, layOut, monthOf, rowsOf, spanOf, weeksFor } from './sla/journey'

const API = '/admin/sla-policies'
const ALL = 'all'

const historyRows = (canEdit) => (changes) => changes.map((c) => ({
  key: c.change_id, at: c.at, who: c.by,
  did: `changed ${c.changes.map((s) => `${s.label} from ${s.old_days ?? 0} to ${plural(s.new_days, 'day')}`).join(', ')}`,
  undo: canEdit ? () => api.post(`${API}/revert/${c.change_id}`) : undefined,
}))

/** The whole journey in one line; every number is one SLA. */
function Road({ at, onPick, rows, steps, month, on, hot, onHot, wasOf }) {
  const placed = (id) => (id === MONTH ? month : steps.filter((r) => r.stage === id))
  const seg = (r) => (
    <em key={r.id} className={[hot === r.id && 'is-hot', !r.copy && r.days !== wasOf(r.id) && 'is-changed'].filter(Boolean).join(' ')} style={{ flexGrow: r.days }}
      title={`${r.name}: ${plural(r.days, 'day')}`} onPointerEnter={() => onHot(r.id)} onPointerLeave={() => onHot(null)}>{r.days}</em>
  )
  return (
    <div className={`adm-road${at === ALL ? ' is-all' : ''}`}>
      {STAGES.map((g) => {
        const days = spanOf(placed(g.id))
        const cra = placed(g.id).filter((r) => r.lane === 'cra')
        const side = rows.filter((r) => r.stage === g.id && (r.lane === 'watch' || (r.lane === 'extra' && !on.includes(r.id))))
        return (
          <button key={g.id} type="button" className={g.id === MONTH ? 'is-month' : ''} aria-pressed={at === g.id} style={{ flexGrow: days }} onClick={() => onPick(at === g.id ? ALL : g.id)}>
            <span><b>{g.name}</b><small>{plural(days, 'day')}</small></span>
            <i>{placed(g.id).filter((r) => r.lane !== 'cra').map(seg)}</i>
            {cra.length > 0 && <i>{cra.map(seg)}</i>}
            {side.length > 0 && <i className="is-side">{side.map(seg)}</i>}
          </button>
        )
      })}
    </div>
  )
}

function Journey({ saved, canEdit, reload }) {
  const { say, fail } = useAdmin()
  const [draft, setDraft] = useState({})
  const [at, setAt] = useState(ALL)
  const [on, setOn] = useState([])
  const [hot, setHot] = useState(null)
  const [held, setHeld] = useState(null)
  const [busy, setBusy] = useState(false)

  const rows = saved.map((r) => ({ ...r, days: draft[r.id] ?? r.days }))
  const wasOf = (id) => saved.find((r) => r.id === id)?.days
  const changed = rows.filter((r) => r.days !== wasOf(r.id))
  const plain = layOut(rows).total
  const before = layOut(saved).total
  const { steps, total } = layOut(rows, on)
  const month = monthOf(rows)
  // A site has one repair at a time.
  const flip = (r) => setOn(on.includes(r.id) ? on.filter((id) => id !== r.id) : [...on.filter((id) => !(isRepair(r.id) && isRepair(id))), r.id])

  const seen = at === MONTH ? month : steps.filter((r) => at === ALL || r.stage === at)
  const first = at === ALL ? 0 : Math.min(...seen.map((r) => r.from))
  const main = seen.map((r) => ({ ...r, from: r.from - first }))
  const here = (lane) => rows.filter((r) => r.lane === lane && (at === ALL || r.stage === at))
  const extra = here('extra')
  const watch = here('watch')
  const scale = held ?? weeksFor(Math.max(...main.map((r) => r.from + r.days), 6))
  const small = held ?? weeksFor(Math.max(...[...extra, ...watch].map((r) => r.days), 6))
  const hotRow = [...rows, ...steps].find((r) => r.id === hot)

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
  const bar = (r, more) => <Bar key={r.id} row={r} was={r.copy ? r.days : wasOf(r.id)} hot={hot === r.id} onHot={setHot} onHold={setHeld} disabled={!canEdit || busy} onChange={(days) => setDraft({ ...draft, [r.id]: days })} {...more} />
  const legs = at === ALL ? STAGES.filter((g) => g.id !== MONTH) : STAGES.filter((g) => g.id === at)
  return (
    <>
      <section className="adm-card adm-path" aria-label="The journey">
        <header>
          <p><b><CountUp value={total} /></b> days from on air to accepted{total === plain ? ', if every step takes all of its time' : `, ${total - plain} of them for what went wrong`}</p>
          <p className={`adm-readout${hotRow ? ' is-on' : ''}`} aria-hidden="true">{hotRow ? <>{hotRow.name} <strong>{plural(hotRow.days, 'day')}</strong></> : 'Every number is one SLA'}</p>
        </header>
        <Road at={at} onPick={setAt} rows={rows} steps={steps} month={month} on={on} hot={hot} onHot={setHot} wasOf={wasOf} />
      </section>
      <section className="adm-card adm-gantt" aria-label="Steps">
        <header><h2>{at === ALL ? 'The whole journey' : legs[0].name}</h2><p>{at === ALL ? `${plain} days without problems` : <Link onClick={() => setAt(ALL)}>Show the whole journey</Link>}</p></header>
        {legs.map((g) => (
          <div key={g.id} className="adm-leg">
            {at === ALL && <h3>{g.name}<small>{plural(spanOf(steps.filter((r) => r.stage === g.id)), 'day')}</small></h3>}
            <ul>{main.filter((r) => r.stage === g.id).map((r) => bar(r, { scale }))}</ul>
          </div>
        ))}
        {at === ALL && <p className="adm-hint">ICT and CRA run at the same time, so only the longer one counts. The monthly plan is not part of a site’s journey.</p>}
      </section>
      {extra.length > 0 && (
        <section className="adm-card adm-gantt is-extra" aria-label="Only if something goes wrong">
          <header><h2>Only if something goes wrong</h2><p>Switch one on to see what it does to the journey</p></header>
          <ul>{extra.map((r) => bar(r, { scale: small, children: <Switch label={`Count ${r.name}`} on={on.includes(r.id)} onChange={() => flip(r)} /> }))}</ul>
        </section>
      )}
      {watch.length > 0 && (
        <section className="adm-card adm-gantt" aria-label="Reminders">
          <header><h2>Reminders</h2><p>They run beside the work and add no days</p></header>
          <ul>{watch.map((r) => bar(r, { scale: small }))}</ul>
        </section>
      )}
      {changed.length > 0 && <SaveBar busy={busy} onSave={save} onDiscard={() => setDraft({})}><b>{plural(changed.length, 'change')}</b>{plain !== before && ` A site gets ${plain} days, not ${before}.`}</SaveBar>}
    </>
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
      <div className="adm-place">{saved ? <Journey saved={saved} canEdit={canEdit} reload={reload} /> : <PageWait error={error} onRetry={reload} />}</div>
      {history && <HistorySheet title="SLA changes" url={`${API}/history`} rows={historyRows(canEdit)} onUndone={reload} onClose={() => setHistory(false)} />}
    </AdminPage>
  )
}
