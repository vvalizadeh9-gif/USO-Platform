import { useMemo, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { useTip } from '../../components/insights-kit/tip'
import TickBox from '../../components/work-kit/TickBox'
import ProvinceCell from '../../components/ProvinceCell'
import { Chip, Fa, RoundChip, SiteCell, VillagesCell } from './cells'
import { SiteFile } from './fixes/FixParts'
import { plural, shortDay, teamLabel } from './words'

/** What is wrong with the ticked sites. The categories the contractor gave
 * are picked until the reviewer picks their own. */
function ProblemQuestion({ sites, categories, busy, onBack, onSend }) {
  const tip = useTip()
  const given = useMemo(() => new Set(sites.flatMap((site) => site.reason_categories ?? []).map((name) => name.toLowerCase())), [sites])
  const [own, setOwn] = useState(null)
  const picked = own ?? new Set(categories.map((c) => c.name).filter((name) => given.has(name.toLowerCase())))
  const toggle = (name) => {
    const next = new Set(picked)
    if (!next.delete(name)) next.add(name)
    setOwn(next)
  }
  return (
    <div className="rg-ask">
      <b id="dta-problem">What is the problem of {sites.length === 1 ? sites[0].site_code : `these ${sites.length} sites`}?</b>
      <div className="dta-picks" role="group" aria-labelledby="dta-problem">
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={picked.has(c.name)} onClick={() => toggle(c.name)}
            {...(c.owner_role_name ? tip({ rows: [{ label: `Goes to ${teamLabel(c.owner_role_name)}` }] }) : {})}>
            {c.name}
          </button>
        ))}
      </div>
      <span className="dta-do">
        <button type="button" className="ik-second-button" onClick={onBack}>Cancel</button>
        <button type="button" className="ik-main-button" disabled={!picked.size || busy} aria-busy={busy || undefined} onClick={() => onSend([...picked])}>Send {plural(sites.length, 'site')}</button>
      </span>
    </div>
  )
}

/** Why a site is not normal, or what was decided about it. */
function Said({ site }) {
  if (site.decision) return <span className="dta-quiet">{site.result === 'Ready' ? 'Sent to drive test' : 'Sent to problematic'}</span>
  if (!site.not_normal?.length) return null
  return site.not_normal.map((why) => <span key={why.technology ?? why.comment} className="rg-why">{why.technology && <Chip>{why.technology}</Chip>}<Fa>{why.comment || why.reason}</Fa></span>)
}

const ICON = { bad: 'close', good: 'tick' }

/** The sites of one result with what can be done about them: the buttons stand
 * on the sites they move, and stay in view while these are read. */
function Group({ tone, title, sites, ticking, leaving, categories, busy, onConfirm, onSend }) {
  const [asking, setAsking] = useState(false)
  const open = ticking ? sites.filter((site) => site.state === 'to_decide') : []
  const ticked = open.filter((site) => ticking.ticks.has(site.task_id))
  const some = ticked.length > 0
  if (!sites.length) return null
  return (
    <section className={`rg is-${tone}`} aria-label={title}>
      <header>
        <span className="rg-tick">{open.length > 0 && <TickBox label={`Select all: ${title}`} checked={some && ticked.length === open.length} some={some && ticked.length < open.length} onChange={() => ticking.toggleAll(open)} />}</span>
        <h3><Glyph name={ICON[tone]} size={18} />{title}<span>{sites.length}</span></h3>
        {open.length > 0 && !asking && (
          <span className="dta-do">
            <button type="button" className="ik-second-button" disabled={!some || busy} onClick={() => setAsking(true)}>Send {some && tone === 'bad' ? `${ticked.length} ` : ''}to problematic</button>
            {tone === 'good' && <button type="button" className="ik-main-button" disabled={!some || busy} aria-busy={busy || undefined} onClick={() => onConfirm(ticked)}>Send {some ? `${ticked.length} ` : ''}to drive test</button>}
          </span>
        )}
        {asking && some && <ProblemQuestion sites={ticked} categories={categories} busy={busy} onBack={() => setAsking(false)} onSend={async (names) => { if (await onSend(ticked, names)) setAsking(false) }} />}
      </header>
      <ul>
        {sites.map((site) => {
          const canTick = open.includes(site)
          const gone = leaving?.keys.has(site.task_id) ? ` is-leaving-${leaving.way}` : ''
          return (
            <li key={site.task_id} className={`${canTick ? 'can-tick' : ''}${gone}`} onClick={canTick ? () => ticking.toggle(site) : undefined}>
              <span className="rg-tick">{canTick && <TickBox label={`Select ${site.site_code}`} checked={ticking.ticks.has(site.task_id)} onChange={() => ticking.toggle(site)} />}</span>
              <SiteCell site={site}><RoundChip site={site} round={site.round} /></SiteCell>
              <span className="rg-place"><ProvinceCell name={site.province} /></span>
              <span className="rg-villages"><VillagesCell villages={site.villages} /> {site.villages?.length === 1 ? 'village' : 'villages'}</span>
              <span className="rg-said"><Said site={site} />{site.file && <span onClick={(e) => e.stopPropagation()}><SiteFile taskId={site.task_id} file={site.file} /></span>}</span>
              <span className="dta-quiet">{site.submitted_at ? shortDay(site.submitted_at) : ''}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/**
 * The sites of a batch by what the contractor found: not normal first, then
 * normal. A batch comes here when the contractor has answered all of it.
 * @param {{ sites: object[], ticking?: ReturnType<import('./useTicks').useTicks>, leaving: object | null, categories: object[],
 *   busy: boolean, onConfirm: (sites: object[]) => void, onSend: (sites: object[], names: string[]) => Promise<unknown> }} props  ticking: nothing can be decided without it
 */
export default function ResultsGroups({ sites, ...rest }) {
  if (!sites.length) return <p className="wk-none">No sites match these filters.</p>
  return (
    <div className="rg-all">
      <Group tone="bad" title="Not normal" sites={sites.filter((site) => site.result === 'NotReady')} {...rest} />
      <Group tone="good" title="Normal" sites={sites.filter((site) => site.result === 'Ready')} {...rest} />
    </div>
  )
}
