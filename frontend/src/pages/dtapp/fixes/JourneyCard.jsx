import { useState } from 'react'
import api from '../../../api/client'
import WorkCard from '../../../components/work-kit/WorkCard'
import { CardBody } from '../CardParts'
import { Fa } from '../cells'
import { HistoryState } from '../SiteHistory'
import { useLoad } from '../useLoad'
import { plural, shortDay, teamLabel } from '../words'
import { PM_NAME, roleWords } from './fixWords'

/** The last steps that are shown at first. */
const LAST_STEPS = 4

const Who = ({ step }) => [step.person, roleWords(step.role)].filter(Boolean).map((words, i) => (
  <span key={words}>{i > 0 && ', '}<Fa>{words}</Fa></span>
))

function Step({ step }) {
  return (
    <li className={step.kind === 'done' ? 'is-done' : undefined}>
      <b>{step.text}{step.team && ` ${step.team}`}</b>
      <p className="dta-quiet"><Who step={step} /> · {shortDay(step.at)}</p>
      {step.comment && <p className="fx-said"><Fa>{step.comment}</Fa></p>}
    </li>
  )
}

function Now({ now, mine }) {
  const holder = mine ? 'you' : now.team ? teamLabel(now.role) || now.team : PM_NAME
  return (
    <li className="is-now">
      <b>Now with {holder}</b>
      <p className="dta-quiet">Since {shortDay(now.since)}, {plural(now.days, 'day')}{now.days_late > 0 && <span className="dta-bad"> ({plural(now.days_late, 'day')} late)</span>}</p>
    </li>
  )
}

/** Person by person: who had the site, when, and what they said; at the end,
 * who has it now (UEP-130).
 * @param {{ fix: { id: number, site_code: string }, mine: boolean, turn?: string }} props
 *   mine: it is with the person who looks. turn: changes when it was answered. */
export default function JourneyCard({ fix, mine, turn = '' }) {
  const [all, setAll] = useState(false)
  const load = useLoad(() => api.get(`/hc/fixes/${fix.id}/journey`).then((r) => r.data), `${fix.id} ${turn}`, { memo: `fix-journey:${fix.id}:${turn}` })
  const steps = load.data?.steps ?? []
  const hidden = all ? 0 : Math.max(0, steps.length - LAST_STEPS)
  return (
    <WorkCard label={`Journey of ${fix.site_code}`} className="dta-act"
      head={<header className="dta-head"><h2>Journey</h2>{load.data && <span className="is-end dta-quiet">{plural(load.data.total_days, 'day')} in total</span>}</header>}>
      <CardBody label="Journey">
        {!load.data ? <HistoryState error={load.error} onRetry={load.reload} /> : (
          <>
            {hidden > 0 && <button type="button" className="wk-link fx-earlier" onClick={() => setAll(true)}>Show {plural(hidden, 'earlier step')}</button>}
            <ol className="fx-journey">
              {steps.slice(hidden).map((step, i) => <Step key={`${step.at} ${i}`} step={step} />)}
              {load.data.now && <Now now={load.data.now} mine={mine} />}
            </ol>
          </>
        )}
      </CardBody>
    </WorkCard>
  )
}
