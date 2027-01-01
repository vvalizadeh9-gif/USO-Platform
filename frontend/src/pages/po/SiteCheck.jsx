import { useMemo, useState } from 'react'
import { SCOPES, billion, dayText, kindName, scopeText, siteCheck, sitesIn } from './model'

const STATES = { bought: 'In IFS', due: 'To issue', waiting: 'Not due', none: 'No order' }
const MOST = 200

function Site({ code, site }) {
  if (!site) return <section className="ik-card po-check"><header><h2>{code}</h2><p>This site is not in SMART.</p></header></section>
  return (
    <section className="ik-card po-check" aria-label={code}>
      <header>
        <h2>{code}</h2>
        <p>{site.flow}, {site.province}{site.tower ? `, tower ${site.tower}` : ', no tower type'}. {site.cp ? `CP ${dayText(site.cp)}` : 'No CP yet'}{site.soa ? `, SOA ${dayText(site.soa)}` : ''}.</p>
      </header>
      <dl>
        {site.scopes.map((s) => <div key={s.scope} className={`is-${s.state}`}><dt>{SCOPES[s.scope]}</dt><dd><b>{STATES[s.state]}</b><span title={s.text}>{s.text}</span></dd></div>)}
      </dl>
      {site.jobs.map((j) => (
        <p key={j.key} className="po-answer"><span>{kindName(j.kind)}, {scopeText(j.left.length ? j.left : j.scopes)}</span><b>{j.status === 'check' ? 'Check first' : j.amount == null ? `No ${j.missing.join(', ')}` : `${billion(j.amount)} bn rial`}</b></p>
      ))}
      {site.twice.map((r) => <p key={r.scope} className="po-answer is-twice"><span>{scopeText(r.scope.split('+'))} was ordered twice</span><b>{billion(r.amount)} bn rial</b></p>)}
    </section>
  )
}

/** Any site ID, or a pasted list: what IFS has, what is due, and the amount. */
export default function SiteCheck({ data, jobs }) {
  const [text, setText] = useState('')
  const codes = useMemo(() => sitesIn(text), [text])
  const shown = codes.slice(0, MOST)
  return (
    <>
      <section className="ik-card po-ask">
        <label htmlFor="po-sites">Type or paste site IDs</label>
        <textarea id="po-sites" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="E6988, H7051" spellCheck={false} />
        <p>{codes.length === 0 ? `${Object.keys(data.sites).length.toLocaleString('en-US')} USO sites can be checked.` : `${codes.length} ${codes.length === 1 ? 'site' : 'sites'}${codes.length > MOST ? `, the first ${MOST} are shown` : ''}`}</p>
      </section>
      <div className="po-checks">{shown.map((code) => <Site key={code} code={code} site={siteCheck(code, data, jobs)} />)}</div>
    </>
  )
}
