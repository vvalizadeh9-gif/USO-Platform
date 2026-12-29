import { useState } from 'react'
import { TextArea } from '../../components/work-kit/Field'
import Reveal from '../../components/work-kit/Reveal'
import WorkCard from '../../components/work-kit/WorkCard'
import { CardBody, CardButtons, Note, SiteHead } from './CardParts'
import { Chip, Fa, Facts } from './cells'
import SiteHistory from './SiteHistory'
import { plural } from './words'
import { provinceName } from '../../lib/provinceNames'

const LEAST_NOTE = 3

function Due({ fix, allowed }) {
  if (fix.days_late > 0) return <span className="is-end"><Chip tone="bad">{plural(fix.days_late, 'day')} late</Chip></span>
  if (allowed == null) return null
  return <span className="is-end dta-quiet">{plural(Math.max(0, allowed - fix.days_open), 'day')} left</span>
}

/** The team says the problem is not theirs. "Move" gives the new team a new
 * deadline, so it asks once more. */
function MoveRequest({ fix, team, busy, readOnly, onAnswer }) {
  const [sure, setSure] = useState(false)
  const { to_category: to, reason } = fix.move
  return (
    <Note icon="arrow" title={`${team} asks to move it to ${to}`}>
      {reason && <Fa>{reason}</Fa>}
      {!readOnly && (
        <span className="dta-do is-wide">
          {sure ? (
            <>
              <button type="button" className="ik-second-button" onClick={() => setSure(false)}>Cancel</button>
              <button type="button" className="ik-main-button" disabled={busy} onClick={() => onAnswer(fix, true)}>Yes, new deadline</button>
            </>
          ) : (
            <>
              <button type="button" className="ik-second-button" disabled={busy} onClick={() => onAnswer(fix, false)}>Keep</button>
              <button type="button" className="ik-second-button" disabled={busy} onClick={() => setSure(true)}>Move</button>
            </>
          )}
        </span>
      )}
    </Note>
  )
}

/** One open fix: whose it is, its problem, everything that happened to the
 * site, and "Mark fixed" for the team (UEP-83). */
export default function FixCard({ fix, team, allowed, others, busy, readOnly, onFixed, onAnswer }) {
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const next = others
    ? `${plural(others, 'more fix', 'more fixes')} open on this site. It goes back to a health check when all are done.`
    : `${fix.site_code} goes back to Health check assignment, as round ${(fix.round_no || 1) + 1}.`
  const buttons = asking
    ? { back: { label: 'Back', onClick: () => setAsking(false) }, main: { label: 'Mark fixed', busy, disabled: note.trim().length < LEAST_NOTE, onClick: () => onFixed(fix, note.trim()) } }
    : { main: { label: `Mark fixed for ${team}`, onClick: () => setAsking(true) } }
  return (
    <WorkCard label={`Fix of ${fix.site_code}`} className="dta-act is-tall" head={<SiteHead site={fix}><Due fix={fix} allowed={allowed} /></SiteHead>}
      foot={!readOnly && <CardButtons {...buttons} />}>
      <CardBody label="Problem and history">
        {asking ? (
          <Reveal>
            <TextArea label="What was done?" rows={4} maxLength={1000} placeholder="Power is back, link repaired" value={note} onChange={setNote} />
            <p className="dta-quiet dta-after">{next}</p>
          </Reveal>
        ) : (
          <>
            <Facts facts={[['Owning team', team], ['Province', provinceName(fix.province)], ['Problem', fix.category], ['Technology', (fix.technologies || []).join(', ')]]} />
            {fix.move && <MoveRequest fix={fix} team={team} busy={busy} readOnly={readOnly} onAnswer={onAnswer} />}
            <h3 className="dta-label">What happened</h3>
            <SiteHistory workItemId={fix.work_item_id} path={false} version={fix.move ? 'asked' : ''} />
          </>
        )}
      </CardBody>
    </WorkCard>
  )
}
