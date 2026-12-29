import Glyph from '../../../components/insights-kit/Glyph'
import { Fa } from '../../../components/work/parts'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { FieldError, TextArea, TextField } from '../../../components/work-kit/Field'
import PickField from '../../../components/work-kit/PickField'
import ShamsiDateField from '../../../components/work-kit/ShamsiDateField'
import TickBox from '../../../components/work-kit/TickBox'
import { toLatinDigits } from '../../../lib/persianDigits'
import { LetterFiles, SsvReports } from './Attachments'
import { effectsOf, shown, villagesOf } from './correctModel'
import { DT_RESULTS, RESULTS, SITE_FIELDS, TECHS, VILLAGE_FIELDS } from './fields'

const KEEP = 'Keep as it is'
const words = (list) => list.map((v) => ({ value: v, label: v }))

/** Under a value: where it comes from. A corrected CPM value can go back. */
function Origin({ now, name, changed, onTake }) {
  if (changed) return <p className="cr-from is-new">Was {shown(now.value, name)}</p>
  if (now.source !== 'corrected') return <p className="cr-from">{now.source === 'cpm' ? 'From CPM' : 'From UEP'}</p>
  return (
    <p className="cr-from is-kept"><Glyph name="lock" size={12} /><span title="Corrected in UEP. A CPM file does not change it.">CPM says <bdi>{shown(now.cpm, name)}</bdi></span>
      <button type="button" onClick={() => onTake(now.cpm)}>Use CPM</button></p>
  )
}

function TechToggles({ label, value, onChange, error }) {
  const flip = (t) => onChange(TECHS.filter((x) => (x === t ? !value.includes(x) : value.includes(x))))
  return (
    <div className="wk-field">
      <span className="wk-label">{label}</span>
      <div className="cr-techs" role="group" aria-label={label}>
        {TECHS.map((t) => <button key={t} type="button" aria-pressed={value.includes(t)} onClick={() => flip(t)}>{value.includes(t) && <Glyph name="tick" size={12} />}{t}</button>)}
      </div>
      <FieldError>{error}</FieldError>
    </div>
  )
}

/** One value of the record. `now` is missing for many sites: blank keeps it. */
function Value({ field, now, edit, onChange, lists, error }) {
  const value = edit ?? now?.value ?? (field.kind === 'techs' ? [] : '')
  const changed = now ? edit !== undefined && String(edit) !== String(now.value) : edit !== undefined
  const placeholder = now ? '' : KEEP
  const put = (v) => onChange(!now && v === '' ? undefined : v)
  const common = { label: field.label, value, error, onChange: put }
  let control
  if (field.kind === 'techs') control = <TechToggles {...common} />
  else if (field.kind === 'pick') control = <PickField {...common} options={lists[field.list]} placeholder={placeholder || 'Empty'} />
  else if (field.kind === 'date') control = <ShamsiDateField {...common} />
  else control = <TextField {...common} dir="auto" placeholder={placeholder} inputMode={field.kind === 'number' ? 'decimal' : undefined} onChange={(v) => put(field.kind === 'number' ? toLatinDigits(v) : v)} />
  return (
    <div className={`cr-value${field.wide ? ' is-wide' : ''}${changed ? ' is-changed' : ''}`}>
      {control}{now && <Origin now={now} name={field.key} changed={changed} onTake={onChange} />}
    </div>
  )
}

const Notice = ({ lines, icon = 'info' }) => (lines.length ? <div className="cr-note wk-enter" role="status"><Glyph name={icon} size={16} /><div>{lines.map((l) => <p key={l}>{l}</p>)}</div></div> : null)

export function DriveTestPart({ sites, one, draft, put, lists, errors, files, onGone }) {
  const set = (key) => (v) => put({ dt: without({ ...draft.dt, [key]: v }) })
  const now = (key) => one?.dt[key]
  const result = draft.dt.result ?? one?.dt.result.value
  const field = (key, label, kind, list) => <Value field={{ label, kind, list }} now={now(key)} edit={draft.dt[key]} onChange={set(key)} lists={lists} error={errors[key]} />
  return (
    <>
      {field('contractor', 'DT contractor', 'pick', 'dt_contractors')}
      {field('assigned', 'Assigned on', 'date')}
      <div className={`cr-value is-wide${draft.dt.result && draft.dt.result !== one?.dt.result.value ? ' is-changed' : ''}`}>
        <div className="wk-field"><span className="wk-label">Drive test</span>
          <WordSwitch small label="Drive test" options={words(DT_RESULTS)} value={result} onChange={(v) => set('result')(!one && v === draft.dt.result ? undefined : v)} /></div>
        {one && <Origin now={one.dt.result} changed={draft.dt.result !== undefined && draft.dt.result !== one.dt.result.value} onTake={set('result')} />}
      </div>
      {result === 'Done' && field('date', 'Drive test date', 'date')}
      {result === 'Problematic' && field('category', 'Problem', 'pick', 'problems')}
      <Notice lines={effectsOf(sites, draft)} />
      {one?.villages.length > 0 && (result === 'Done' || one.villages.some((v) => v.report)) && <SsvReports site={one} draft={draft} files={files} onGone={onGone} error={errors.files} />}
    </>
  )
}

const without = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))

const MARK = { Approved: ['tick', 'approved'], Rejected: ['close', 'rejected'], Waiting: ['clock', 'pending'] }
function Now({ techs }) {
  const all = Object.entries(techs), same = new Set(all.map(([, r]) => r)).size === 1
  const worst = ['Rejected', 'Waiting', 'Approved'].find((r) => all.some(([, x]) => x === r)), [icon, tone] = MARK[worst]
  return <span className={`xp-answer is-${tone}`} title={all.map(([t, r]) => `${t} ${r}`).join(', ')}><i><Glyph name={icon} size={12} /></i><b>{same ? worst : `${all.filter(([, r]) => r === worst).map(([t]) => t).join(', ')} ${worst}`}</b></span>
}

function VillageTicks({ villages, many, part, ids, onTick, error }) {
  const all = villages.length > 0 && ids.length === villages.length
  return (
    <div className="cr-value is-wide">
      <div className={`cr-ticks${many ? ' is-many' : ''}`} role="group" aria-label="Villages to correct">
        <label className="is-all"><TickBox label="All villages" checked={all} some={ids.length > 0 && !all} onChange={() => onTick(all ? [] : villages.map((v) => v.id))} /><b>All villages</b><small>{ids.length} of {villages.length} ticked</small></label>
        <div className="cr-list">
          {villages.map((v) => (
            <label key={v.id}><TickBox label={v.code} checked={ids.includes(v.id)} onChange={() => onTick(ids.includes(v.id) ? ids.filter((x) => x !== v.id) : [...ids, v.id])} />
              <Fa>{v.info.name.value}</Fa><small>{many && `${v.siteCode}, `}{v.code}</small><Now techs={v[part].techs} /></label>
          ))}
        </div>
      </div>
      <FieldError>{error}</FieldError>
    </div>
  )
}

/** ICT or CRA: which villages, and what is right for them. */
export function AnswerPart({ part, sites, draft, put, lists, errors, files, onGone }) {
  const name = part.toUpperCase(), d = draft[part], villages = villagesOf(sites, draft)
  const left = sites.length - new Set(villages.map((v) => v.site)).size
  if (!villages.length) return <Notice lines={[`${name} starts after the drive test is done.`]} />
  const set = (patch) => put({ [part]: { ...d, ...patch } })
  const chosen = villages.filter((v) => d.ids.includes(v.id))
  const tick = (ids) => {
    // The letter fills the form until it is touched, and only where every
    // ticked village has the same one: no letter goes to another village unseen.
    const ticked = villages.filter((v) => ids.includes(v.id)).map((v) => v[part])
    const common = (key) => (ticked.every((r) => r[key] === ticked[0][key]) ? ticked[0]?.[key] ?? '' : '')
    const fresh = !Object.keys(d.picks).length
    set({ ids, ...(fresh ? Object.fromEntries(['no', 'date', 'category', 'owner', 'comment'].map((key) => [key, common(key)])) : {}) })
  }
  const techs = TECHS.filter((t) => (chosen.length ? chosen : villages).some((v) => t in v[part].techs))
  const same = (t) => { const r = new Set(chosen.filter((v) => t in v[part].techs).map((v) => v[part].techs[t])); return r.size === 1 ? [...r][0] : '' }
  const result = (t) => d.picks[t] ?? same(t)
  const answers = techs.map(result), needs = answers.some((r) => r && r !== 'Waiting')
  const pickAll = (r) => set({ picks: Object.fromEntries(techs.map((t) => [t, r])) })
  return (
    <>
      {left > 0 && <Notice lines={[`${left} ${left === 1 ? 'site is' : 'sites are'} left out: the drive test is not done.`]} />}
      <VillageTicks villages={villages} many={sites.length > 1} part={part} ids={d.ids} onTick={tick} error={errors.ids} />
      {chosen.length > 0 && (
        <>
          <div className="cr-value is-wide wk-enter">
            <div className="wk-field"><span className="wk-label">Right {name} result</span>
              <div className="cr-results">
                {techs.length > 1 && <div><b>All</b><WordSwitch small label="All technologies" options={words(RESULTS)} value={new Set(answers).size === 1 ? answers[0] : ''} onChange={pickAll} /></div>}
                {techs.map((t) => <div key={t}><b>{t}</b><WordSwitch small label={`${t} result`} options={words(RESULTS)} value={result(t)} onChange={(r) => set({ picks: { ...d.picks, [t]: r } })} /></div>)}
              </div></div>
          </div>
          {answers.includes('Rejected') && (
            <>
              <PickField label="Why rejected" value={d.category} error={errors.category} placeholder="Pick a reason" options={lists.reasons[part].map((r) => ({ value: r.label, label: r.label }))}
                onChange={(category) => set({ category, owner: lists.reasons[part].find((r) => r.label === category).owner ?? '' })} />
              <PickField label="Owner" value={d.owner} error={errors.owner} placeholder="Pick an owner" options={lists.owners} onChange={(owner) => set({ owner })} />
            </>
          )}
          {needs && (
            <>
              <TextField label="Letter number" value={d.no} error={errors.no} onChange={(no) => set({ no: toLatinDigits(no), picks: filled(d.picks, techs, same) })} />
              <ShamsiDateField label="Letter date" value={d.date} error={errors.date} onChange={(date) => set({ date, picks: filled(d.picks, techs, same) })} />
            </>
          )}
          {answers.includes('Rejected') && <div className="is-wide"><TextArea label="Comment" rows={2} dir="auto" value={d.comment} error={errors.comment} onChange={(comment) => set({ comment, picks: filled(d.picks, techs, same) })} /></div>}
          {needs && <LetterFiles part={part} chosen={chosen} draft={draft} files={files} onGone={onGone} error={errors.files} />}
        </>
      )}
    </>
  )
}
/** Changing only the letter keeps every result as it is, and still saves. */
const filled = (picks, techs, same) => (Object.keys(picks).length ? picks : Object.fromEntries(techs.filter(same).map((t) => [t, same(t)])))

const Locked = ({ items }) => (
  <dl className="cr-locked is-wide" title="UEP finds the row in the CPM file by these, so they stay as they are">
    <Glyph name="lock" size={14} />{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
  </dl>
)

export function SitePart({ one, draft, put, lists, errors }) {
  const fields = SITE_FIELDS.filter((f) => one || f.bulk)
  return (
    <>
      {one && <Locked items={[['Site ID', one.code], ['Site type', one.type]]} />}
      {fields.map((f) => <Value key={f.key} field={f} now={one?.site[f.key]} edit={draft.site[f.key]} lists={lists} error={errors[f.key]}
        onChange={(v) => put({ site: without({ ...draft.site, [f.key]: !one && Array.isArray(v) && !v.length ? undefined : v }) })} />)}
    </>
  )
}

export function VillagePart({ one, at, onAt, draft, put, lists }) {
  const v = one.villages.find((x) => x.id === at) ?? one.villages[0], edits = draft.village[v.id] ?? {}
  return (
    <>
      <div className="is-wide"><PickField label="Village" value={String(v.id)} onChange={(id) => onAt(Number(id))} options={one.villages.map((x) => ({ value: String(x.id), label: x.info.name.value, hint: x.code }))} /></div>
      <Locked items={[['Village ID', v.code]]} />
      {VILLAGE_FIELDS.map((f) => <Value key={`${v.id}${f.key}`} field={f} now={v.info[f.key]} edit={edits[f.key]} lists={lists}
        onChange={(value) => put({ village: { ...draft.village, [v.id]: { ...edits, [f.key]: value } } })} />)}
    </>
  )
}
