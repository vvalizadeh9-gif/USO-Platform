import { useMemo, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import SelectField from '../../components/insights-kit/SelectField'
import CountUp from '../../components/insights/CountUp'
import { CATEGORIES, GROUPS, PROVINCES, TYPES, monthName, newRow, rialText, rowsFrom, sumOf, towerName, typeOf } from './model'

const EMPTY = { site: '', type: '', province: '', tower: '', contractor: '' }
const NEEDS = { 'PO type': 'Choose a PO type', province: 'Choose a province', tower: 'Choose a tower', contractor: 'Choose a contractor', category: 'Set the category', twice: 'Twice in this list' }

const TypeOptions = () => GROUPS.map((g) => <optgroup key={g} label={g}>{TYPES.filter((t) => t.group === g).map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</optgroup>)
const ProvinceOptions = () => PROVINCES.map((p) => <option key={p}>{p}</option>)
const TowerOptions = ({ data }) => Object.keys(data.towers).map((t) => <option key={t} value={t}>{towerName(t).replace(' m', '')}</option>)

/** One site by hand. The ID alone is enough for a site that SMART knows. */
function OneSite({ data, onAdd }) {
  const [form, setForm] = useState(EMPTY)
  const idRef = useRef(null)
  const set = (key) => (e) => setForm((now) => ({ ...now, [key]: e.target.value }))
  const code = form.site.trim().toUpperCase()
  const guess = useMemo(() => (code ? newRow({ site: code, type: form.type || undefined }, data) : null), [code, form.type, data])
  const known = code in data.sites
  const add = (e) => {
    e.preventDefault()
    if (!code) return
    onAdd([{ site: code, type: form.type || undefined, province: form.province || undefined, tower: form.tower || undefined, contractor: form.contractor || undefined }])
    setForm(EMPTY)
    idRef.current?.focus()
  }
  return (
    <form className="po-one" onSubmit={add}>
      <label>Site ID<input ref={idRef} value={form.site} onChange={set('site')} placeholder="E6988" spellCheck={false} autoComplete="off" /></label>
      <label>PO type<select value={form.type || guess?.type || ''} onChange={set('type')}><option value="">Choose</option><TypeOptions /></select></label>
      <label>Province<select value={form.province || guess?.province || ''} onChange={set('province')}><option value="">Choose</option><ProvinceOptions /></select></label>
      <label>Tower<select value={form.tower || guess?.tower || ''} onChange={set('tower')}><option value="">Choose</option><TowerOptions data={data} /></select></label>
      <label className="is-wide">Contractor<input list="po-contractors" value={form.contractor || guess?.contractor || ''} onChange={set('contractor')} placeholder="Choose or type" /></label>
      <button type="submit" className="ik-main-button" disabled={!code}><Icon name="plus" size={16} />Add</button>
      <p role="status">{!code ? 'UEP fills the rest for a site that is in SMART. You can change it.' : known ? 'Filled from SMART.' : 'Not in SMART, so please fill every field.'}</p>
    </form>
  )
}

/** Many sites at once: pasted from Excel, a file, or a month of SMART. */
function ManySites({ data, onAdd, onFile, onTemplate }) {
  const [text, setText] = useState('')
  const [month, setMonth] = useState(String(data.months[0]?.month ?? ''))
  const [over, setOver] = useState(false)
  const fileRef = useRef(null)
  const found = useMemo(() => rowsFrom(text, data), [text, data])
  const rows = data.months.find((m) => String(m.month) === month)?.rows ?? []
  const drop = (e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]) }
  return (
    <div className="po-many">
      <div className={`po-paste${over ? ' is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <textarea aria-label="Paste the request" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Paste the rows from Excel, or only site IDs.\nColumns can be in any order. You can also drop a file here.'} spellCheck={false} />
        <div>
          <button type="button" className="ik-main-button" disabled={!found.length} onClick={() => { onAdd(found); setText('') }}>Add {found.length ? `${found.length} ${found.length === 1 ? 'site' : 'sites'}` : 'sites'}</button>
          <button type="button" className="ik-second-button" onClick={() => fileRef.current.click()}><Icon name="upload" size={16} />Excel file</button>
          <input ref={fileRef} type="file" accept=".xlsx,.csv" hidden aria-label="Excel file" onChange={(e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = '' }} />
          <button type="button" className="po-link" onClick={onTemplate}>Empty Excel file for PMO</button>
        </div>
      </div>
      {rows.length > 0 && (
        <div className="po-smart">
          <b>From SMART</b>
          <p>Sites that reached their PO milestone in</p>
          <SelectField label="Month" options={data.months.map((m) => ({ value: String(m.month), label: monthName(m.month) }))} value={month} onChange={setMonth} />
          <button type="button" className="ik-second-button" onClick={() => onAdd(rows)}>Add {rows.length} lines</button>
        </div>
      )}
    </div>
  )
}

function Row({ row, data, fresh, onChange, onRemove, onCategory }) {
  const set = (key) => (e) => onChange(row.id, { [key]: e.target.value })
  const lacks = (what) => (row.missing.includes(what) ? 'is-missing' : undefined)
  const only = row.missing.length === 1 && row.missing[0] === 'category'
  return (
    <tr className={fresh == null ? undefined : 'is-new'} style={fresh == null ? undefined : { animationDelay: `${fresh * 20}ms` }}>
      <th scope="row">{row.site}</th>
      <td><select className={lacks('PO type')} aria-label={`PO type of ${row.site}`} value={row.type ?? ''} onChange={set('type')}><option value="" disabled>Choose</option><TypeOptions /></select></td>
      <td><select className={lacks('province')} aria-label={`Province of ${row.site}`} value={row.province ?? ''} onChange={set('province')}><option value="" disabled>Choose</option><ProvinceOptions /></select></td>
      <td><select className={lacks('tower')} aria-label={`Tower of ${row.site}`} value={row.tower ?? ''} onChange={set('tower')}><option value="" disabled>Choose</option><TowerOptions data={data} /></select></td>
      <td className="is-long"><input className={lacks('contractor')} list="po-contractors" aria-label={`Contractor of ${row.site}`} title={row.contractor} defaultValue={row.contractor} key={row.contractor} placeholder="Choose or type" onBlur={(e) => e.target.value !== row.contractor && onChange(row.id, { contractor: e.target.value.trim() })} /></td>
      <td className="po-cat">{row.category ? <b title={row.forced ? 'Fixed by the region' : undefined}>{row.category}{row.bonus && <small>+BND</small>}</b> : row.contractor ? <span className="po-cats" role="group" aria-label={`Category of ${row.contractor}`}>{CATEGORIES.map((c) => <button key={c} type="button" onClick={() => onCategory(row.contractor, c)}>{c}</button>)}</span> : null}</td>
      <td className="is-num">{row.amount == null ? <span className="po-miss">{only ? NEEDS.category : NEEDS[row.missing[0]]}</span> : <CountUp value={row.amount} />}</td>
      <td><button type="button" className="ik-round" aria-label={`Remove ${row.site}`} onClick={() => onRemove(row.id)}><Icon name="close" size={14} /></button></td>
    </tr>
  )
}

/** The total of the request, and what each type of PO brings to it. */
function Receipt({ rows, onConfirm, confirmed }) {
  const ready = rows.filter((r) => r.amount != null), open = rows.length - ready.length, total = sumOf(ready)
  const groups = GROUPS.map((g) => ({ name: g, own: ready.filter((r) => typeOf(r.type).group === g) }))
  return (
    <aside className="ik-card po-receipt" aria-label="Total of the request">
      <h2>New POs</h2>
      <p className="po-sum"><strong><CountUp value={total} /></strong> IRR</p>
      <i className="po-stack" aria-hidden="true">{groups.map((g, i) => <u key={g.name} className={`is-${i}`} style={{ flexGrow: total ? sumOf(g.own) / total : 0 }} />)}</i>
      <dl>{groups.map((g, i) => <div key={g.name}><dt><i className={`is-${i}`} />{g.name}<small>{g.own.length} {g.own.length === 1 ? 'PO' : 'POs'}</small></dt><dd>{rialText(sumOf(g.own))}</dd></div>)}</dl>
      <footer>
        <p role="status">{open ? `${open} of ${rows.length} ${open === 1 ? 'line needs' : 'lines need'} an answer first.` : confirmed ? 'Confirmed.' : rows.length ? 'Every line has its amount.' : 'Add the sites of the PMO request.'}</p>
        <button type="button" className="ik-main-button" disabled={!rows.length || open > 0} onClick={onConfirm}><Icon name="tick" size={16} />Confirm {rows.length || ''} {rows.length === 1 ? 'PO' : 'POs'}</button>
      </footer>
    </aside>
  )
}

/** What the PMO asked for. Every line gets its amount at once. */
export default function RequestTab({ data, rows, contractors, fresh, confirmed, onAdd, onFile, onTemplate, onChange, onRemove, onClear, onCategory, onConfirm }) {
  const [openOnly, setOpenOnly] = useState(false)
  const open = rows.filter((r) => r.amount == null)
  const shown = openOnly && open.length ? open : rows
  return (
    <>
      <datalist id="po-contractors">{Object.keys(contractors).sort().map((name) => <option key={name} value={name} />)}</datalist>
      <section className="ik-card po-add" aria-label="Add sites">
        <div><h2>One site</h2><OneSite data={data} onAdd={onAdd} /></div>
        <div><h2>Many sites</h2><ManySites data={data} onAdd={onAdd} onFile={onFile} onTemplate={onTemplate} /></div>
      </section>
      <div className="po-work">
        <section className="ik-card po-list" aria-labelledby="po-list">
          <header>
            <div><h2 id="po-list">Request</h2><p>{rows.length ? `${rows.length} ${rows.length === 1 ? 'PO' : 'POs'}` : 'No site yet'}</p></div>
            {rows.length > 0 && (
              <div className="ik-tools">
                {open.length > 0 && <button type="button" className="ik-second-button" aria-pressed={openOnly} onClick={() => setOpenOnly(!openOnly)}>{openOnly ? 'Show all' : `Show ${open.length} to complete`}</button>}
                <button type="button" className="po-link" onClick={onClear}>Clear</button>
              </div>
            )}
          </header>
          {rows.length === 0 ? <p className="po-empty">Add one site, paste a list, or take a month from SMART. The amounts appear here.</p> : (
            <div className="po-scroll">
              <table>
                <thead><tr><th>Site ID</th><th>PO type</th><th>Province</th><th>Tower</th><th>Contractor</th><th>Cat.</th><th className="is-num">Amount (IRR)</th><th aria-label="Remove" /></tr></thead>
                <tbody>{shown.map((r) => <Row key={r.id} row={r} data={data} fresh={fresh.get(r.id)} onChange={onChange} onRemove={onRemove} onCategory={onCategory} />)}</tbody>
              </table>
            </div>
          )}
        </section>
        <Receipt rows={rows} confirmed={confirmed} onConfirm={onConfirm} />
      </div>
    </>
  )
}
