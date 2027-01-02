import { useState } from 'react'
import { TextArea } from '../../../components/work-kit/Field'
import Reveal from '../../../components/work-kit/Reveal'
import WorkCard from '../../../components/work-kit/WorkCard'
import { CardBody, CardButtons, Choices, Note, SiteHead } from '../CardParts'
import { Fa } from '../cells'
import { provinceName } from '../../../lib/provinceNames'
import { SiteFile, Urgency } from './FixParts'

const LEAST_REASON = 3
const OTHER = 'Other'
const NOTHING = { ask: null, note: '', team: '', reason: '' }

const whereTo = (team) => {
  if (!team) return null
  return team === OTHER ? 'It goes to the PM and the coordinator. They decide.' : `It goes directly to ${team}.`
}

/** One site of the Fix queue: what is broken, the contractor's file, and the
 * team's answer: resolved, or not my area (UEP-130).
 * @param {{ fix: object, teams: string[], busy: boolean, onResolved: Function, onPass: Function }} props */
export default function TeamCard({ fix, teams, busy, onResolved, onPass }) {
  const [{ ask, note, team, reason }, setForm] = useState(NOTHING)
  const set = (change) => setForm((old) => ({ ...old, ...change }))
  const back = { label: 'Back', onClick: () => setForm(NOTHING) }
  const buttons = {
    resolved: { back, main: { label: 'Mark resolved', busy, onClick: () => onResolved(fix, note.trim()) } },
    pass: { back, main: { label: 'Send', busy, disabled: !team || reason.trim().length < LEAST_REASON, onClick: () => onPass(fix, team === OTHER ? null : team, reason.trim()) } },
  }[ask] ?? { back: { label: 'Not my area', onClick: () => set({ ask: 'pass' }) }, main: { label: 'Resolved', onClick: () => set({ ask: 'resolved' }) } }

  return (
    <WorkCard label={`Fix of ${fix.site_code}`} className="dta-act" foot={<CardButtons {...buttons} />}
      head={<SiteHead site={fix} history><span className="dta-quiet">{provinceName(fix.province)}</span><Urgency fix={fix} /></SiteHead>}>
      <CardBody label="Problem">
        {ask === 'resolved' && (
          <Reveal>
            <TextArea label="Comment" note="optional" rows={3} maxLength={1000} placeholder="Batteries replaced" value={note} onChange={(text) => set({ note: text })} />
            <p className="dta-quiet dta-after">The PM or the coordinator confirms it. Then the site goes back to a health check.</p>
          </Reveal>
        )}
        {ask === 'pass' && (
          <Reveal>
            <h3 className="dta-label">Who should fix it?</h3>
            <div className="fx-teams"><Choices label="Who should fix it?" options={[...teams, OTHER]} value={team} onChange={(name) => set({ team: name })} /></div>
            {team && <p className="dta-quiet" aria-live="polite">{whereTo(team)}</p>}
            <TextArea label="Why, in a few words" rows={2} maxLength={1000} value={reason} onChange={(text) => set({ reason: text })} />
          </Reveal>
        )}
        {!ask && (
          <>
            {fix.sent_back && <Note icon="back" title="Not fixed yet">{fix.moved_why && <Fa>{fix.moved_why}</Fa>}</Note>}
            <Problems fix={fix} />
            <SiteFile taskId={fix.task_id} file={fix.file} />
            {fix.also_waiting_on.length > 0 && <p className="dta-quiet">Also with {fix.also_waiting_on.join(', ')}</p>}
          </>
        )}
      </CardBody>
    </WorkCard>
  )
}

/** What the contractor said, technology by technology. */
export function Problems({ fix }) {
  return (
    <ul className="fx-problems">
      {fix.problems.map((row) => (
        <li key={row.technology}><b>{row.technology}</b><span>{row.comment ? <Fa>{row.comment}</Fa> : 'No detail was recorded'}</span></li>
      ))}
    </ul>
  )
}
