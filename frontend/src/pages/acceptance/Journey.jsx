import { useCallback, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import GlidingTabs from '../../components/work-kit/GlidingTabs'
import { useLoad } from '../../components/useLoad'
import { LetterNo } from './AcceptanceBits'
import { fetchJourney } from './api'
import { markOf, openEnds, stepsFor, whenOf } from './journeyModel'
import { Change } from './Story'
import { countOf, longDay } from './words'

const BOTH = ''
const TABS = [{ value: BOTH, label: 'Both' }, { value: 'ICT', label: 'ICT' }, { value: 'CRA', label: 'CRA' }]

/** Where the village stands with one authority today, and who has it. */
function Side({ authority, name, tone, holder, days, since }) {
  return (
    <div>
      <span className="wk-state"><i className={`wk-key is-${tone}`} /><b>{authority}</b></span>
      <span>{name}</span>
      <small>{holder ? `${holder}, ${countOf(days, 'day')}` : since && longDay(since)}</small>
    </div>
  )
}

function JourneyStep({ step, at, isTheirs, showAuthority }) {
  const { tone, icon } = markOf(step.kind)
  return (
    <li className={isTheirs ? 'is-theirs' : undefined} style={{ '--i': Math.min(at, 12) }}>
      <span className={`av-mark is-${tone}`}><Glyph name={icon} size={14} /></span>
      <div>
        {step.after > 0 && <small className="av-gap">{countOf(step.after, 'day')} later</small>}
        <p className="av-what"><b>{step.title}</b>{showAuthority && step.authority && <span className="av-side">{step.authority}</span>}</p>
        <p className="av-who">{step.who ? <><b>{step.who}</b>, {step.role}</> : 'From a file, no name in it'}</p>
        <time dateTime={step.at}>{whenOf(step.at, step.day_only)}</time>
        {step.result && <p>{step.result}</p>}
        {step.letter && <p>Letter <LetterNo no={step.letter.no} />{step.letter.date && <>, {step.letter.date}</>}</p>}
        {step.changes?.map((change) => <Change key={change.name} {...change} />)}
        {step.note && <p className="av-said" dir="auto">{step.note}</p>}
      </div>
    </li>
  )
}

/** Not done yet: a hollow mark, so it is never read as an approval. */
function OpenEnd({ end, at, showAuthority }) {
  return (
    <li style={{ '--i': Math.min(at, 12) }}>
      <span className="av-mark is-next"><Glyph name="clock" size={14} /></span>
      <div>
        <p className="av-what"><b>{end.title}</b>{showAuthority && <span className="av-side">{end.authority}</span>}</p>
        <p className="av-who">{end.holder}, {countOf(end.days, 'day')}</p>
      </div>
    </li>
  )
}

/**
 * The approval journey of one village with ICT and CRA: who did what, and when.
 * @param {{ villageId: number, edition?: number, person?: string, start?: string }} props
 *   person: whose steps are marked. edition: counts the saves, so it is read again.
 */
export default function Journey({ villageId, person, start = BOTH }) {
  const [side, setSide] = useState(start)
  const read = useCallback(() => fetchJourney(villageId), [villageId])
  const { data, error, reload } = useLoad(read)
  if (error && !data) return <div className="av-problem" role="alert"><span>{error}</span><button type="button" className="wk-link" onClick={reload}>Try again</button></div>
  if (!data) return <div className="av-story-bones" role="status" aria-label="Loading the journey"><i /><i /><i /></div>
  const steps = stepsFor(data.steps, side)
  return (
    <>
      <div className="av-sides">{data.sides.map((s) => <Side key={s.authority} {...s} />)}</div>
      <GlidingTabs look="tray" label="Whose steps" value={side} onChange={setSide} options={TABS} />
      <ol key={side} className="av-journey">
        {steps.map((step, i) => (
          <JourneyStep key={step.id} step={step} at={i} isTheirs={Boolean(person) && step.who === person} showAuthority={side === BOTH} />
        ))}
        {openEnds(data.sides, side).map((end, i) => <OpenEnd key={end.authority} end={end} at={steps.length + i} showAuthority={side === BOTH} />)}
      </ol>
    </>
  )
}
