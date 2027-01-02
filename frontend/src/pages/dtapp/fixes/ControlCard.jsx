import { useState } from 'react'
import { TextArea } from '../../../components/work-kit/Field'
import Reveal from '../../../components/work-kit/Reveal'
import WorkCard from '../../../components/work-kit/WorkCard'
import { provinceName } from '../../../lib/provinceNames'
import { CardBody, CardButtons, Choices, Note, SiteHead } from '../CardParts'
import { Fa } from '../cells'
import { SiteFile, Urgency } from './FixParts'
import { Problems } from './TeamCard'

const LEAST_REASON = 3

/** Why it waits for the PM: a team resolved it, or could not name a team. */
function Waiting({ fix }) {
  return (
    <Note icon={fix.to_confirm ? 'tick' : 'arrow'} title={fix.to_confirm ? `${fix.category} says it is fixed` : `${fix.category} does not know whose it is`}>
      {fix.moved_why && <Fa>{fix.moved_why}</Fa>}
    </Note>
  )
}

/** One problem for the PM and the chosen coordinator: confirm that it is fixed,
 * send it to any team, or mark it resolved (UEP-130).
 * @param {{ fix: object, teams: string[], busy: boolean, readOnly: boolean, onClose: Function, onSend: Function }} props */
export default function ControlCard({ fix, teams, busy, readOnly, onClose, onSend }) {
  const [ask, setAsk] = useState(null)
  const [team, setTeam] = useState('')
  const [comment, setComment] = useState('')
  const said = comment.trim()
  const open = (kind, first = '') => { setAsk(kind); setTeam(first); setComment('') }
  const back = { label: 'Back', onClick: () => open(null) }
  // The team that called it fixed has to hear what is not.
  const needsReason = fix.to_confirm && team === fix.category
  const names = fix.with_pm ? teams : teams.filter((name) => name !== fix.category)

  const buttons = {
    send: { back, main: { label: 'Send', busy, disabled: !team || (needsReason && said.length < LEAST_REASON), onClick: () => onSend(fix, team, said) } },
    close: { back, main: { label: 'Mark resolved', busy, onClick: () => onClose(fix, said) } },
  }[ask] ?? (fix.to_confirm
    ? { back: { label: 'Not fixed', onClick: () => open('send', fix.category) }, main: { label: 'Confirm as fixed', busy, onClick: () => onClose(fix, '') } }
    : { back: { label: 'Mark resolved', onClick: () => open('close') }, main: { label: 'Send to a team', onClick: () => open('send') } })

  return (
    <WorkCard label={`Problem of ${fix.site_code}`} className="dta-act" foot={!readOnly && <CardButtons {...buttons} />}
      head={<SiteHead site={fix} history><span className="dta-quiet">{provinceName(fix.province)}</span><Urgency fix={fix} /></SiteHead>}>
      <CardBody label="Problem">
        {ask === 'send' && (
          <Reveal>
            <h3 className="dta-label">Who should fix it?</h3>
            <div className="fx-teams"><Choices label="Who should fix it?" options={names} value={team} onChange={setTeam} /></div>
            <TextArea label={needsReason ? 'What is not fixed yet?' : 'Comment'} note={needsReason ? undefined : 'optional'} rows={3} maxLength={1000} value={comment} onChange={setComment} />
          </Reveal>
        )}
        {ask === 'close' && (
          <Reveal>
            <TextArea label="Comment" note="optional" rows={3} maxLength={1000} value={comment} onChange={setComment} />
            <p className="dta-quiet dta-after">The site goes back to the health check assignment.</p>
          </Reveal>
        )}
        {!ask && (
          <>
            {fix.with_pm && <Waiting fix={fix} />}
            <Problems fix={fix} />
            <SiteFile taskId={fix.task_id} file={fix.file} />
            {fix.also_waiting_on.length > 0 && <p className="dta-quiet">Also with {fix.also_waiting_on.join(', ')}</p>}
          </>
        )}
      </CardBody>
    </WorkCard>
  )
}
