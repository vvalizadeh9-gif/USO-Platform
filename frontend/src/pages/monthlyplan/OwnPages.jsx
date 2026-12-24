import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import CountUp from '../../components/work-kit/CountUp'
import DrawnTick from '../../components/work-kit/DrawnTick'
import { TextArea } from '../../components/work-kit/Field'
import Reveal from '../../components/work-kit/Reveal'
import { EmptyNote } from '../../components/work-kit/WorkCard'
import { useSay } from '../../components/work-kit/useSay'
import { useAuth } from '../../context/AuthContext'
import { currentShamsiPeriod, planningPeriod } from '../../lib/shamsi'
import NumberField from './NumberField'
import { paceOf } from './board'
import { BoardState, Load, Pace } from './parts'
import { monthEn, periodOf } from './period'
import { parseCount } from './planForm'
import { KEYS, STREAMS } from './streams'
import { useBoard } from './useBoard'

const digits = /^\d{0,5}$/

/** One stream as a card: the number, the work behind it, what to do, and the running month. */
function Card({ stream, at, n, number, facts, onDrag, state, run, now, children }) {
  return (
    <section className="ik-card pb-card" style={{ '--i': at }} aria-label={stream.name}>
      <header><h2>{stream.name}</h2>{state}</header>
      <div className="pb-hero">{number ?? <b>{n == null ? '–' : <CountUp value={n} />}</b>}<span>{stream.unit}</span></div>
      <Load n={n ?? 0} holds={facts.holds} usual={facts.usual} onDrag={onDrag} />
      <p className="pb-facts"><span>Usually <b>{facts.usual}</b></span><span>You hold <b>{facts.holds}</b></span></p>
      {children}
      {now && <footer><span>{monthEn(run.shamsi_month)} so far</span><Pace x={paceOf(now.done, now.pip, run)} at={(run.day / run.days) * 100} /></footer>}
    </section>
  )
}
/** The foot of the three cards: what happens next, and the one button. */
const Foot = ({ words, children }) => <footer className="ik-card pb-act"><p key={words} className="wk-enter">{words}</p>{children}</footer>
const Said = ({ children }) => <span className="wk-state"><DrawnTick size={16} />{children}</span>

/** The month being planned and the running one, for the person who signed in. */
function useOwn(rows, isMine) {
  const period = periodOf(useSearchParams()[0]) ?? planningPeriod()
  const board = useBoard(period, currentShamsiPeriod())
  const [next, run] = board.boards ?? []
  return { ...board, month: monthEn(period.month), next, run, me: next?.[rows].find(isMine), before: run?.[rows].find(isMine) }
}

/** A coordinator: a PIP for each stream to confirm, or to comment on. */
export function CoordinatorPage() {
  const { user } = useAuth()
  const { month, next, run, me, before, error, reload, busy, send } = useOwn('coordinators', (c) => c.id === user.id)
  const { say, message } = useSay()
  const [notes, setNotes] = useState({}) // stream -> { want, text }
  const [tried, setTried] = useState(false)
  const title = `Your PIP for ${month}`
  if (!next || !me) {
    return (
      <InsightsPage title={title} className="pb-page pl-page">
        {next ? <div className="ik-card"><EmptyNote title="No region is assigned to you">Ask the PM or an administrator.</EmptyNote></div> : <BoardState error={error} onRetry={reload} />}
      </InsightsPage>
    )
  }
  const open = KEYS.filter((k) => me.streams[k].status === 'Assigned')
  const noted = open.filter((k) => notes[k])
  const isWrong = (k) => !notes[k].text.trim() || parseCount(notes[k].want) == null
  const change = (k, part) => setNotes({ ...notes, [k]: { ...notes[k], ...part } })
  const toggle = (k) => { const left = { ...notes }; if (left[k]) delete left[k]; else left[k] = { want: String(me.streams[k].pip), text: '' }; setNotes(left) }
  const answer = async () => {
    setTried(true)
    if (noted.some(isWrong)) return
    const wrong = await send('answer', { answers: open.map((stream) => (notes[stream] ? { stream, count: parseCount(notes[stream].want), comment: notes[stream].text.trim() } : { stream })) })
    if (wrong) say.bad(wrong)
    else say.good(noted.length ? 'Your answer is with the PM' : 'Your PIP is confirmed')
  }
  const rest = open.length - noted.length
  const comments = `${noted.length} comment${noted.length === 1 ? '' : 's'}`
  const label = !noted.length ? `Confirm ${open.length === KEYS.length ? 'all three' : open.length}` : rest ? `Confirm ${rest}, send ${comments}` : `Send ${comments}`
  const stateOf = (k) => {
    const { status, asked } = me.streams[k]
    if (status === 'Assigned') return <button type="button" className="wk-link" aria-expanded={Boolean(notes[k])} onClick={() => toggle(k)}>{notes[k] ? 'Cancel' : 'Comment'}</button>
    if (status === 'Commented') return <span className="wk-state"><i className="wk-key is-wait" />You asked {asked}</span>
    return status && <Said>{status}</Said>
  }
  const asked = KEYS.some((k) => me.streams[k].status === 'Commented')
  const word = !next.assigned ? 'The PM has not set your PIP yet' : asked ? 'Your answer is with the PM' : 'Your PIP is approved'
  return (
    <InsightsPage title={title} className="pb-page pl-page" aside={<b title={me.regions.join(', ')}>{regionsText(me.regions)}</b>}>
      {message}
      <div className="pb-cards">
        {STREAMS.map((x, i) => {
          const note = me.streams[x.key].status === 'Assigned' && notes[x.key]
          return (
            <Card key={x.key} stream={x} at={i} n={me.streams[x.key].pip} facts={me.streams[x.key]} run={run} now={before?.streams[x.key]} state={stateOf(x.key)}>
              {note && <Reveal><div className="pb-note">
                <span><span>I can do</span><NumberField label={`Your number, ${x.name}`} value={note.want} onChange={(want) => digits.test(want) && change(x.key, { want })} /></span>
                <TextArea label="Why?" rows={2} dir="auto" maxLength={1000} value={note.text} error={tried && !note.text.trim() ? 'Write a few words.' : undefined} onChange={(text) => change(x.key, { text })} />
              </div></Reveal>}
            </Card>
          )
        })}
      </div>
      <Foot words={open.length ? 'Confirm the numbers, or comment on one.' : word}>
        {open.length > 0 && <button type="button" className="ik-main-button" disabled={busy} onClick={answer}>{label}</button>}
      </Foot>
    </InsightsPage>
  )
}

/** Four or more names do not fit beside the title on a small laptop. */
const regionsText = (regions) => (regions.length > 3 ? `${regions.length} regions` : regions.join(', '))

/** A contractor: shares its target, then sees the PIP the PM has set. */
export function ContractorPage() {
  const { month, next, run, me, before, error, reload, busy, send } = useOwn('contractors', () => true)
  const { say, message } = useSay()
  const [typed, setTyped] = useState({})
  if (!me) {
    return (
      <InsightsPage title={`Your target for ${month}`} className="pb-page pl-page">
        {next ? <div className="ik-card"><EmptyNote title="No PIP for your company">The monthly plan is for drive test contractors.</EmptyNote></div> : <BoardState error={error} onRetry={reload} />}
      </InsightsPage>
    )
  }
  const facts = (k) => me.streams[k]
  const isSet = KEYS.some((k) => facts(k).pip != null)
  const isShared = KEYS.every((k) => facts(k).asked != null)
  const textOf = (k) => typed[k] ?? String(facts(k).start)
  const share = async () => {
    const wrong = await send('target', Object.fromEntries(KEYS.map((k) => [k, parseCount(textOf(k))])))
    if (wrong) say.bad(wrong)
    else say.good('Your target is with the PM')
  }
  const stateOf = ({ pip, asked }) => {
    if (!isSet) return isShared && <Said>Shared</Said>
    return asked != null && <Said>{pip === asked ? 'As you asked' : `You asked ${asked}`}</Said>
  }
  const editing = !isSet && !isShared
  return (
    <InsightsPage title={`Your ${isSet ? 'PIP' : 'target'} for ${month}`} className="pb-page pl-page">
      {message}
      <div className="pb-cards">
        {STREAMS.map((x, i) => {
          const own = facts(x.key)
          const set = (n) => digits.test(n) && setTyped({ ...typed, [x.key]: n })
          return (
            <Card key={x.key} stream={x} at={i} n={editing ? Number(textOf(x.key)) || 0 : isSet ? own.pip : own.asked} facts={own} run={run} now={before?.streams[x.key]}
              onDrag={editing ? set : undefined} state={stateOf(own)}
              number={editing ? <NumberField label={`Your target, ${x.name}`} value={textOf(x.key)} onChange={set} /> : undefined} />
          )
        })}
      </div>
      <Foot words={editing ? 'The PM sees your three numbers, then sets your PIP.' : isSet ? 'Set by the PM' : 'The PM now sets your PIP'}>
        {editing && <button type="button" className="ik-main-button" disabled={busy || KEYS.some((k) => parseCount(textOf(k)) == null)} onClick={share}>Share my target</button>}
      </Foot>
    </InsightsPage>
  )
}
