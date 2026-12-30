import { useMemo, useState } from 'react'
import api from '../../../../api/client'
import Glyph from '../../../../components/insights-kit/Glyph'
import { useAdmin } from '../../kit/adminContext'
import { Find, Go, Quiet } from '../../kit/parts'
import { plural } from '../../kit/words'
import SitePanel from './SitePanel'
import SiteTable from './SiteTable'
import StageLadder from './StageLadder'
import { GROUPS, inList, isOpen, partName } from './stages'

const EMPTY = { early: 'No site before on air changed.', live: 'No site on air changed.' }

/** The answers given on the page, not saved yet: site id -> true or false, and which go back to drive test. */
function useAnswers(onSaved) {
  const { say, fail } = useAdmin()
  const [answers, setAnswers] = useState({})
  const [stays, setStays] = useState([])
  const [busy, setBusy] = useState(false)
  const retests = (site) => site.can_retest && !stays.includes(site.id)
  const save = async (sites) => {
    const list = sites.filter((s) => s.id in answers).map((s) => ({ requests: s.requests, take: answers[s.id], retest: answers[s.id] && retests(s) }))
    setBusy(true)
    try {
      await api.post('/admin/cpm/comparisons/answers', { answers: list })
      say(`${plural(list.length, 'site')} answered`)
      setAnswers({})
      onSaved()
    } catch (err) { fail(err) }
    setBusy(false)
  }
  return {
    answers, busy, save, retests,
    give: (id, take) => setAnswers((a) => ({ ...a, [id]: take })),
    takeAll: (sites) => setAnswers((a) => ({ ...Object.fromEntries(sites.map((s) => [s.id, true])), ...a })),
    setRetest: (id, on) => setStays((s) => (on ? s.filter((x) => x !== id) : [...s, id])),
  }
}

function Foot({ open, listed, mine }) {
  const given = open.filter((s) => s.id in mine.answers).length
  const left = listed.filter((s) => !(s.id in mine.answers)).length
  return (
    <footer className="wc-foot">
      <p className="adm-hint">{given ? `${given} of ${open.length} answered, not saved yet` : 'UEP keeps its own value until you save.'}</p>
      <span className="wc-gap" />
      {left > 0 && <Quiet onClick={() => mine.takeAll(listed)}>Take all {left}{given ? ' left' : ''}</Quiet>}
      <Go disabled={!given || mine.busy} onClick={() => mine.save(open)}>{mine.busy ? 'Saving' : given ? `Save ${plural(given, 'answer')}` : 'Save'}</Go>
    </footer>
  )
}

/** The changed sites by stage: who waits for an answer, and what UEP took over by itself. */
export default function ByStage({ sites, canAnswer, tabs, onSaved }) {
  const { say, fail } = useAdmin()
  const mine = useAnswers(onSaved)
  const [pick, setPick] = useState(null)
  const [find, setFind] = useState('')
  const [openId, setOpenId] = useState(null)
  const open = useMemo(() => sites.filter((s) => isOpen(s)), [sites])
  const chosen = pick ?? (open.length ? { group: 'live', part: 'open' } : { group: 'early', part: null })
  const listed = inList(sites, { ...chosen, find })
  const asked = listed.filter(isOpen)
  const at = listed.findIndex((s) => s.id === openId), site = listed[at]
  const name = GROUPS[chosen.group], part = partName(chosen.part, canAnswer)
  const answer = (take) => { mine.give(site.id, take); if (at < listed.length - 1) setOpenId(listed[at + 1].id); else setOpenId(null) }
  const restore = async () => {
    try { await api.post(`/admin/cpm/removed-sites/${site.restore_id}/restore`); say(`${site.site_code} is back in UEP`); setOpenId(null); onSaved() } catch (err) { fail(err) }
  }
  return (
    <div className="wc-page">
      <section className="adm-card wc-totals" aria-label="Changed sites by stage">
        {tabs}
        <StageLadder sites={sites} chosen={chosen} canAnswer={canAnswer} onPick={setPick} />
      </section>
      <section className="adm-card wc-list" aria-label="Changed sites">
        <div className="wc-head">
          <h2>{name}</h2>
          {chosen.part && <button type="button" className="wc-chip" aria-label={`Clear ${part}`} onClick={() => setPick({ ...chosen, part: null })}>{part}<Glyph name="close" size={12} /></button>}
          <span className="wc-gap" />
          <Find label="Find a site or village" placeholder="Find a site or village" value={find} onChange={setFind} />
        </div>
        <div className="wc-scroll" tabIndex={0} role="region" aria-label={name}>
          {listed.length
            ? <SiteTable key={`${chosen.group}${chosen.part}`} sites={listed} isLive={chosen.group === 'live'} answers={mine.answers} retests={mine.retests} onAnswer={canAnswer && asked.length ? mine.give : null} onOpen={setOpenId} />
            : <div className="wc-empty"><p>{find ? 'No site matches.' : EMPTY[chosen.group]}</p></div>}
        </div>
        {canAnswer && asked.length > 0 && <Foot open={open} listed={asked} mine={mine} />}
      </section>
      {site && (
        <SitePanel site={site} at={at} total={listed.length} onMove={(by) => setOpenId(listed[at + by].id)} onClose={() => setOpenId(null)}
          answer={mine.answers[site.id] ?? null} retest={mine.retests(site)} onRetest={(on) => mine.setRetest(site.id, on)} onAnswer={canAnswer ? answer : null}
          onRestore={canAnswer && site.restore_id ? restore : null} />
      )}
    </div>
  )
}
