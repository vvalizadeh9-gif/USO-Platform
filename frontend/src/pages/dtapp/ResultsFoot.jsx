import { useMemo, useState } from 'react'
import { useTip } from '../../components/insights-kit/tip'
import { roleLabel } from '../../lib/roles'
import { plural } from './words'

const isBad = (site) => site.result === 'NotReady'

/** The question of the "Problematic" step. The categories the contractor gave
 * are picked until the reviewer picks their own. */
function ProblemQuestion({ sites, categories, busy, onBack, onSend }) {
  const tip = useTip()
  const given = useMemo(() => new Set(sites.flatMap((site) => site.reason_categories ?? [])), [sites])
  const [own, setOwn] = useState(null)
  const picked = own ?? new Set(categories.map((c) => c.name).filter((name) => given.has(name)))
  const toggle = (name) => {
    const next = new Set(picked)
    if (!next.delete(name)) next.add(name)
    setOwn(next)
  }
  const question = `What is the problem of ${sites.length === 1 ? 'this site' : `these ${sites.length} sites`}?`
  return (
    <div className="dta-ask">
      <b id="dta-problem">{question}</b>
      <div className="dta-picks" role="group" aria-labelledby="dta-problem">
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={picked.has(c.name)} onClick={() => toggle(c.name)}
            {...(c.owner_role_name ? tip({ rows: [{ label: `Goes to ${roleLabel(c.owner_role_name)}` }] }) : {})}>
            {c.name}
          </button>
        ))}
      </div>
      <span className="dta-do">
        <button type="button" className="ik-second-button" onClick={onBack}>Back</button>
        <button type="button" className="ik-main-button" disabled={!picked.size || busy} aria-busy={busy || undefined} onClick={() => onSend([...picked])}>Send to basket</button>
      </span>
    </div>
  )
}

/** The decision on the ticked results: ready for a drive test, or problematic
 * and with which problem. A site that is not ready can only be problematic. */
export default function ResultsFoot({ sites, categories, busy, onClear, onConfirm, onSend }) {
  const [asking, setAsking] = useState(false)
  const bad = sites.filter(isBad).length
  if (asking && sites.length) {
    return <ProblemQuestion sites={sites} categories={categories} busy={busy} onBack={() => setAsking(false)}
      onSend={async (names) => { if (await onSend(names)) setAsking(false) }} />
  }
  return (
    <>
      <p className="dta-foot-line">
        {sites.length
          ? <><span><b>{plural(sites.length, 'site')}</b>{bad > 0 && `, ${bad} not ready`}</span><button type="button" className="wk-link" onClick={onClear}>Clear</button></>
          : 'Tick results to decide'}
      </p>
      <span className="dta-do">
        <button type="button" className="ik-second-button" disabled={!sites.length || busy} onClick={() => setAsking(true)}>Problematic</button>
        <button type="button" className="ik-main-button" disabled={!sites.length || bad > 0 || busy} aria-busy={busy || undefined}
          title={bad ? 'Untick the sites that are not ready' : undefined} onClick={onConfirm}>Ready for drive test</button>
      </span>
    </>
  )
}
