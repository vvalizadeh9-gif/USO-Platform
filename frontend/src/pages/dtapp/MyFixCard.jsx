import { useState } from 'react'
import { TextArea } from '../../components/work-kit/Field'
import Reveal from '../../components/work-kit/Reveal'
import WorkCard from '../../components/work-kit/WorkCard'
import { provinceName } from '../../lib/provinceNames'
import { CardBody, CardButtons, Choices, Note, SiteHead } from './CardParts'
import { Chip, Fa, Facts } from './cells'
import SiteHistory from './SiteHistory'
import { plural } from './words'

const LEAST_NOTE = 3
const NOTHING = { ask: null, note: '', team: '', reason: '' }

/** One site of the Fix queue: what is broken, what happened before, and the
 * team's answer. @param {{ fix: object, teams: string[], busy: boolean, onFixed: Function, onReroute: Function }} props */
export default function MyFixCard({ fix, teams, busy, onFixed, onReroute }) {
  const [{ ask, note, team, reason }, setForm] = useState(NOTHING)
  const set = (change) => setForm((old) => ({ ...old, ...change }))
  const back = { label: 'Back', onClick: () => setForm(NOTHING) }
  const buttons = {
    fixed: { back, main: { label: 'Mark fixed', busy, disabled: note.trim().length < LEAST_NOTE, onClick: () => onFixed(fix, note.trim()) } },
    move: { back, main: { label: 'Send to the PM', busy, disabled: !team || reason.trim().length < LEAST_NOTE, onClick: () => onReroute(fix, team, reason.trim()) } },
  }[ask] ?? { back: { label: 'Not my area', onClick: () => set({ ask: 'move' }) }, main: { label: 'Mark fixed', onClick: () => set({ ask: 'fixed' }) } }
  const waiting = fix.also_waiting_on.join(', ')

  return (
    <WorkCard label={`Fix of ${fix.site_code}`} className="dta-act is-tall" foot={!fix.reroute_pending && <CardButtons {...buttons} />}
      head={<SiteHead site={fix}>{fix.days_late > 0 && <span className="is-end"><Chip tone="bad">{plural(fix.days_late, 'day')} late</Chip></span>}</SiteHead>}>
      <CardBody label="Problem and history">
        {ask === 'fixed' && (
          <Reveal>
            <TextArea label="What did you do?" rows={4} maxLength={1000} placeholder="Battery bank replaced, runtime now 12 hours a day" value={note} onChange={(text) => set({ note: text })} />
            <p className="dta-quiet dta-after">{waiting ? `The site goes back to a health check when ${waiting} is done too.` : 'The site goes back to a health check.'}</p>
          </Reveal>
        )}
        {ask === 'move' && (
          <Reveal>
            <h3 className="dta-label">Which team does it belong to?</h3>
            <Choices label="Which team does it belong to?" options={teams} value={team} onChange={(name) => set({ team: name })} />
            <TextArea label="Why is it not your team’s work?" rows={3} maxLength={1000} value={reason} onChange={(text) => set({ reason: text })} />
          </Reveal>
        )}
        {!ask && (
          <>
            {fix.reroute_pending && <Note icon="clock" title="Sent to the PM">The PM will confirm who this belongs to.</Note>}
            <h3 className="dta-label">Problem</h3>
            <p className="dta-problem">{fix.issue ? <Fa>{fix.issue}</Fa> : 'No detail was recorded by the field team.'}</p>
            <Facts facts={[['Province', provinceName(fix.province)], ['Technology', fix.technologies.join(', ')], ['Open for', plural(fix.days_open ?? 0, 'day')], ['Also waiting for', waiting || 'Nobody']]} />
            <h3 className="dta-label">What happened</h3>
            <SiteHistory workItemId={fix.work_item_id} path={false} version="" />
          </>
        )}
      </CardBody>
    </WorkCard>
  )
}
