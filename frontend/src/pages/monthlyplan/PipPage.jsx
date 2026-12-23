import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import DrawnTick from '../../components/work-kit/DrawnTick'
import Reveal from '../../components/work-kit/Reveal'
import StepPath from '../../components/work-kit/StepPath'
import { useSay } from '../../components/work-kit/useSay'
import { planningPeriod } from '../../lib/shamsi'
import Board from './Board'
import NumberField from './NumberField'
import { groupsOf, withStatus } from './board'
import { BoardState, Load } from './parts'
import { monthEn, periodOf } from './period'
import { parseCount } from './planForm'
import { KEYS, STREAMS, streamOf } from './streams'
import { useBoard } from './useBoard'

const WORDS = { Assigned: 'waits for an answer', Confirmed: 'confirmed', Commented: 'has a comment', Approved: 'approved' }
const WAY = { Assigned: 'wait', Confirmed: 'ok', Commented: 'comment', Approved: 'set' }
const keyOf = (side, id, stream) => `${side}:${id}:${stream}`

/**
 * Next month (or ?year&month): the PM gives both PIPs, the coordinators
 * answer, the PM's word approves. Everybody else reads it.
 */
export default function PipPage({ canDecide }) {
  const period = periodOf(useSearchParams()[0]) ?? planningPeriod()
  return <Month key={`${period.year}-${period.month}`} period={period} canDecide={canDecide} />
}

function Month({ period, canDecide }) {
  const { boards, error, reload, busy, send } = useBoard(period)
  const { say, message } = useSay()
  const [typed, setTyped] = useState({}) // key -> the text of a number that is not saved yet
  const data = boards?.[0]
  const title = `${monthEn(period.month)} PIP`
  if (!data) return <InsightsPage title={title} className="pb-page pl-page"><BoardState error={error} onRetry={reload} /></InsightsPage>

  const { assigned } = data
  const comments = withStatus(data, 'Commented')
  const waiting = withStatus(data, 'Assigned')
  const silent = [...new Set(waiting.map((w) => w.row.name))]
  const approved = assigned && !comments.length && !waiting.length
  const groups = groupsOf(data, { coordinator: 'One for each coordinator', contractor: 'One for each contractor' })

  const savedOf = (r, k) => (assigned || !canDecide ? r.streams[k].pip : r.streams[k].start)
  const textOf = (side, r, k) => typed[keyOf(side, r.id, k)] ?? String(savedOf(r, k) ?? '')
  const countOf = (side, r, k) => parseCount(textOf(side, r, k))
  const type = (key, text) => /^\d{0,5}$/.test(text) && setTyped((t) => ({ ...t, [key]: text }))
  const forget = () => setTyped({})

  const numbers = groups.flatMap((g) => g.rows.flatMap((r) => KEYS.map((stream) => ({ side: g.side, id: r.id, stream, count: countOf(g.side, r, stream) }))))
  const assign = async () => {
    const wrong = await send('assign', { numbers })
    if (wrong) say.bad(wrong)
    else { forget(); say.good('Both PIPs are assigned') }
  }
  /** After the PIPs went out, the PM's number is saved and approved at once. */
  const decide = async (list, text) => {
    const wrong = await send('decide', { numbers: list })
    forget()
    if (wrong) say.bad(wrong)
    else say.good(text)
  }
  const save = (side, r, k) => {
    if (!assigned || typed[keyOf(side, r.id, k)] === undefined) return
    const count = countOf(side, r, k)
    if (count == null || count === savedOf(r, k)) forget()
    else decide([{ side, id: r.id, stream: k, count }], `${r.name}: ${count} is approved`)
  }
  const remind = async () => { const wrong = await send('remind'); if (wrong) say.bad(wrong); else say.good('Reminder sent') }

  const cell = (side, r, k) => {
    const { holds, usual, asked, status } = r.streams[k]
    const text = textOf(side, r, k)
    const way = side === 'coordinator' ? WAY[status] : assigned && r.streams[k].pip != null ? 'set' : undefined
    const word = side === 'coordinator' ? WORDS[status] : way && WORDS.Approved
    const change = (value) => type(keyOf(side, r.id, k), value)
    const done = () => save(side, r, k)
    return (
      <span className={`pb-cell is-${way ?? 'draft'}`}>
        {canDecide
          ? <NumberField step={false} label={`${streamOf(k).name}, ${r.name}${word ? `, ${word}` : ''}`} value={text} disabled={busy} onChange={change} onBlur={done} />
          : <b className="pb-read">{text || '–'}{word && <span className="sr-only">, {word}</span>}</b>}
        <Load n={Number(text) || 0} holds={holds} usual={usual} onDrag={canDecide && !busy ? change : undefined} onDrop={done} />
        <span className="pb-mark">{way === 'ok' || way === 'set' ? <DrawnTick size={16} /> : way === 'wait' ? <i /> : null}</span>
        {side === 'contractor' && asked != null && String(asked) !== text && <small>asked {asked}</small>}
      </span>
    )
  }
  const under = (side, r) => (side === 'coordinator' ? comments.filter((c) => c.row.id === r.id) : []).map(({ stream, facts }) => {
    const answer = (count) => decide([{ side, id: r.id, stream, count }], `${r.name}: ${count} is approved`)
    return (
      <tr key={`${r.id}${stream}`} className="pb-ask"><td colSpan={STREAMS.length + 1}>
        <Reveal><section aria-label={`Comment of ${r.name}`}>
          <p><b>{r.name} asks {facts.asked} for {streamOf(stream).name}</b> <bdi dir="auto">{facts.comment}</bdi></p>
          {canDecide && <button type="button" className="ik-second-button" disabled={busy} onClick={() => answer(facts.pip)}>Keep {facts.pip}</button>}
          {canDecide && facts.asked !== facts.pip && <button type="button" className="ik-main-button" disabled={busy} onClick={() => answer(facts.asked)}>Set {facts.asked}</button>}
        </section></Reveal>
      </td></tr>
    )
  })
  const aside = (side, k, sum) => {
    if (side !== 'contractor' || groups.length < 2 || !sum) return null
    const gap = sum - groups[0].rows.reduce((n, r) => n + (countOf('coordinator', r, k) ?? 0), 0)
    return <span className={`pb-gap ${gap < 0 ? 'is-short' : 'is-good'}`} key={Math.sign(gap)}>{gap < 0 ? `${-gap} under Internal` : gap ? `${gap} over Internal` : 'Equal to Internal'}</span>
  }

  const names = silent.join(', ')
  let foot
  if (approved) foot = <p className="pb-done wk-enter"><DrawnTick size={20} />Every PIP of {monthEn(period.month)} is approved</p>
  else if (!assigned) {
    foot = canDecide
      ? <><Legend /><button type="button" className="ik-main-button" disabled={busy || numbers.some((n) => n.count == null)} onClick={assign}>Assign both PIPs</button></>
      : <p>The PM has not assigned these PIPs yet</p>
  } else if (canDecide && !comments.length) {
    const keep = () => decide(waiting.map(({ row, stream, facts }) => ({ side: 'coordinator', id: row.id, stream, count: facts.pip })), 'Every PIP is approved')
    foot = (
      <>
        <p>Waiting for {names}</p>
        <button type="button" className="ik-second-button" disabled={busy} onClick={remind}>Remind</button>
        <button type="button" className="ik-second-button" disabled={busy} onClick={keep}>Approve without an answer</button>
      </>
    )
  } else {
    foot = <p>{[comments.length && `${comments.length} comment${comments.length === 1 ? '' : 's'} for ${canDecide ? 'you' : 'the PM'}`, silent.length && `waiting for ${names}`].filter(Boolean).join(', ')}</p>
  }
  return (
    <InsightsPage title={title} className="pb-page pl-page" aside={<span className="pb-steps"><StepPath steps={['Assign', 'Coordinators', 'Approved']} at={approved ? 2 : assigned ? 1 : 0} /></span>}>
      {message}
      <Board groups={groups} of={(side, r, k) => countOf(side, r, k) ?? 0} cell={cell} under={under} aside={aside} foot={foot} />
    </InsightsPage>
  )
}

function Legend() {
  return <p className="pb-legend"><span className="is-bar"><i /></span>Work they hold<span className="is-mark" />Usual month<em>Drag a bar or type a number</em></p>
}
