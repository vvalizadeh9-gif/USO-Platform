import { TextArea } from '../../components/work-kit/Field'
import Reveal from '../../components/work-kit/Reveal'
import WorkCard from '../../components/work-kit/WorkCard'
import { eventWords } from '../../components/work-kit/siteStory'
import { typeLabel } from '../explorer/listModel'
import { CardBody, Note, SiteHead } from './CardParts'
import { Fa, Facts, Outcome, RoundChip } from './cells'
import { SiteFile } from './fixes/FixParts'
import SiteFileField from './SiteFileField'
import { useSiteHistory } from './useSiteHistory'
import { shortDay } from './words'
import { provinceName } from '../../lib/provinceNames'

const RESULTS = [['Normal', 'Normal'], ['NotNormal', 'Not normal']]
const NO_ANSWER = { result: '', comment: '' }

const isAnswered = (answer) => answer?.result === 'Normal' || (answer?.result === 'NotNormal' && answer.comment.trim().length > 0)

/** Checked before: what was wrong, and who fixed it. */
function LastProblem({ task }) {
  const { events } = useSiteHistory(task.work_item_id)
  const failed = events.find((event) => event.kind === 'failed')
  if (!failed) return null
  const fixed = events.find((event) => event.kind === 'fixed')
  return (
    <Note icon="renew" title={eventWords(failed).title}>
      {failed.detail && <Fa>{failed.detail}</Fa>}
      {fixed && <span>{eventWords(fixed).title}, {shortDay(fixed.at)}</span>}
    </Note>
  )
}

function Technology({ name, answer, onChange }) {
  return (
    <li>
      <b>{name}</b>
      <span className="dta-yesno" role="group" aria-label={`${name} result`}>
        {RESULTS.map(([value, label]) => (
          <button key={value} type="button" className={value === 'Normal' ? 'is-good' : 'is-bad'} aria-pressed={answer.result === value} onClick={() => onChange({ ...answer, result: value })}>{label}</button>
        ))}
      </span>
      {answer.result === 'NotNormal' && (
        <Reveal><TextArea label={`What is wrong on ${name}?`} rows={2} maxLength={500} value={answer.comment} onChange={(comment) => onChange({ ...answer, comment })} /></Reveal>
      )}
    </li>
  )
}

const HeadOf = ({ task }) => <SiteHead site={task} history><RoundChip site={task} round={task.round_no} /></SiteHead>

/** One site's result, technology by technology. It is locked once sent. */
export default function HealthCheckForm({ task, answers, busy, onAnswer, onSend, onFile }) {
  const technologies = task.requested_technologies
  const missing = technologies.filter((name) => !isAnswered(answers[name]))
  const send = () => onSend(technologies.map((technology) => {
    const { result, comment } = answers[technology]
    return { technology, result, comment: result === 'NotNormal' ? comment.trim() : null }
  }))
  return (
    <WorkCard label="Health check form" className="dta-act is-tall" head={<HeadOf task={task} />}
      foot={(
        <>
          <p className="dta-foot-line">{missing.length ? `Still needed: ${missing.join(', ')}` : 'You cannot change it after sending'}</p>
          <button type="button" className="ik-main-button" disabled={missing.length > 0 || !technologies.length || busy} aria-busy={busy || undefined} onClick={send}>Send result</button>
        </>
      )}>
      <CardBody label="Technologies">
        <Facts facts={[['Site type', typeLabel(task.site_type)], ['Province', provinceName(task.province)]]} />
        {task.round_no > 1 && <LastProblem task={task} />}
        <h3 className="dta-label">Result per technology</h3>
        <ul className="dta-techs">
          {technologies.map((name) => <Technology key={name} name={name} answer={answers[name] ?? NO_ANSWER} onChange={(answer) => onAnswer({ ...answers, [name]: answer })} />)}
        </ul>
        <SiteFileField task={task} onChange={onFile} />
      </CardBody>
    </WorkCard>
  )
}

/** A result that was sent: what it said, and that it is locked. */
export function SentCheck({ task, onFile }) {
  const ready = task.overall_result === 'Ready'
  return (
    <WorkCard label="Result" className="dta-act is-tall" head={<HeadOf task={task} />}
      foot={<p>{task.reviewed ? 'Locked. The coordinator has decided.' : 'Locked. You can still add a file until the coordinator decides.'}</p>}>
      <CardBody label="Technologies">
        <Facts facts={[['Site type', typeLabel(task.site_type)], ['Province', provinceName(task.province)], ['Batch', task.batch.code], ['Result', <Outcome key="r" good={ready}>{ready ? 'Ready' : 'Not ready'}</Outcome>]]} />
        <h3 className="dta-label">Result per technology</h3>
        <ul className="dta-results">
          {(task.technologies || []).map((row) => (
            <li key={row.technology}><b>{row.technology}</b><Outcome good={row.result === 'Normal'} note={row.comment && <Fa>{row.comment}</Fa>}>{row.result === 'Normal' ? 'Normal' : 'Not normal'}</Outcome></li>
          ))}
        </ul>
        {task.reviewed ? <SiteFile taskId={task.id} file={task.file} /> : <SiteFileField task={task} onChange={onFile} />}
      </CardBody>
    </WorkCard>
  )
}
