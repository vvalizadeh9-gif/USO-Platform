import { useMemo, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { TextArea } from '../../../components/work-kit/Field'
import TickBox from '../../../components/work-kit/TickBox'
import ProvinceCell from '../../../components/ProvinceCell'
import { shamsiDay } from '../../../lib/shamsi'
import { Fa, SiteCell } from '../cells'
import { useTicks } from '../useTicks'
import { plural } from '../words'
import * as api from './api'
import { ShareButton } from './SharePanel'
import { useSubmissions } from './submissionsContext'

const NOTE_MAX = 500
const NONE = []
const keyOf = (row) => row.item_id
const always = () => true
const KINDS = [
  { kind: 'follow_up', tone: 'bad', icon: 'close', title: 'Not in Mojri' },
  { kind: 'waiting', tone: 'wait', icon: 'clock', title: 'Waiting for Mojri' },
  { kind: 'in_mojri', tone: 'good', icon: 'tick', title: 'In Mojri' },
  { kind: 'resent', tone: 'wait', icon: 'renew', title: 'Sent again in a later batch' },
]

/** One village of a batch. `children` stand at its end. */
export function VillageRow({ row, tick, onPress, className, children }) {
  return (
    <li className={className} onClick={onPress}>
      <span className="rg-tick">{tick}</span>
      <SiteCell site={row} />
      <span className="vg-name" title={row.village_name}><Fa>{row.village_name}</Fa><small>{row.village_code}</small></span>
      <span className="rg-place"><ProvinceCell name={row.province} /></span>
      <span className="vg-end">{children}</span>
    </li>
  )
}

/** The late villages of a batch: tell ICT, or send them again. */
function useLate(rows) {
  const { decisions } = useSubmissions()
  const { busy, leaving, decide } = decisions
  const { ticks, ticked, toggle, toggleAll } = useTicks(rows, keyOf, undefined, always)
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const ids = ticked.map(keyOf)
  const raise = async () => {
    const done = await decide({ call: async () => {
      await api.markRaised(ids, note.trim())
      return { text: `${plural(ids.length, 'village')} marked: ICT was told` }
    } })
    if (done) { setAsking(false); setNote('') }
  }
  const resend = () => decide({ keys: ids, way: 'back', call: async () => {
    await api.sendAgain(ids)
    return { text: `${plural(ids.length, 'village')} back in To send` }
  } })
  const none = !ids.length || busy
  return {
    ticks, toggle, leaving,
    box: <TickBox label="Select all: Not in Mojri" checked={ids.length > 0 && ids.length === rows.length} some={ids.length > 0 && ids.length < rows.length} onChange={() => toggleAll(rows)} />,
    buttons: !asking && (
      <span className="dta-do">
        <ShareButton villageIds={ticked.map((row) => row.village_id)} from="not in Mojri yet" />
        <button type="button" className="ik-second-button" disabled={none} onClick={resend}>Send again</button>
        <button type="button" className="ik-main-button" disabled={none} onClick={() => setAsking(true)}>I told ICT</button>
      </span>
    ),
    form: asking && (
      <div className="rg-ask">
        <TextArea label="Note for ICT" note="optional" rows={2} maxLength={NOTE_MAX} value={note} onChange={setNote} />
        <span className="dta-do">
          <button type="button" className="ik-second-button" onClick={() => setAsking(false)}>Cancel</button>
          <button type="button" className="ik-main-button" disabled={none} aria-busy={busy || undefined} onClick={raise}>Save for {plural(ids.length, 'village')}</button>
        </span>
      </div>
    ),
  }
}

function Group({ kind, rows, late, startsOpen }) {
  const [open, setOpen] = useState(startsOpen)
  return (
    <section className={`rg is-${kind.tone}`} aria-label={kind.title}>
      <header>
        <span className="rg-tick">{late?.box}</span>
        <h3><Glyph name={kind.icon} size={18} />{kind.title}<span>{rows.length}</span></h3>
        {late ? late.buttons : (
          <button type="button" className="ik-round vg-open" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the villages: ${kind.title}`} onClick={() => setOpen(!open)}><Glyph name="chevron" size={16} /></button>
        )}
        {late?.form}
      </header>
      {open && (
        <ul>
          {rows.map((row) => (
            <VillageRow key={row.village_id} row={row} className={late ? `can-tick${late.leaving?.keys.has(keyOf(row)) ? ' is-leaving-back' : ''}` : undefined} onPress={late && (() => late.toggle(row))}
              tick={late && <TickBox label={`Select village ${row.village_code}`} checked={late.ticks.has(keyOf(row))} onChange={() => late.toggle(row)} />}>
              {row.raised_at && <span className="dta-quiet" title={row.raised_note || undefined}>ICT told {shamsiDay(row.raised_at)}</span>}
              {kind.kind === 'follow_up' && row.waiting_days != null && <b className="dta-bad">{plural(row.waiting_days, 'day')}</b>}
            </VillageRow>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The villages of a sent batch by what Mojri says; those it misses come
 * first, with what can be done about them. @param {{ villages: object[] }} props */
export default function VillageGroups({ villages }) {
  const { canAct } = useSubmissions()
  const groups = useMemo(() => KINDS.map((kind) => ({ kind, rows: villages.filter((row) => row.mojri === kind.kind) })), [villages])
  const missing = groups[0].rows
  const late = useLate(missing.length ? missing : NONE)
  const shown = groups.filter(({ rows }) => rows.length)
  if (!shown.length) return <p className="wk-none">No villages match these filters.</p>
  return (
    <div className="rg-all">
      {shown.map(({ kind, rows }, i) => <Group key={kind.kind} kind={kind} rows={rows} startsOpen={i === 0} late={canAct && kind.kind === 'follow_up' ? late : undefined} />)}
    </div>
  )
}
