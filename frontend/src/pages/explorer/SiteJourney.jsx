import { useEffect, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { Fa } from '../../components/work/parts'
import { formatGregorian } from '../../lib/dates'
import { letterFileUrl } from '../dtapp/submissions/api'
import { useSaveFile } from '../dtapp/useSaveFile'
import { plural } from './explorerModel'
import { siteFlow, stepActions, stepStory } from './journeyModel'
import '../../styles/site-flow.css'

const STATE_CLASS = { done: 'is-did', passed: 'is-passed', in_progress: 'is-now', upcoming: '' }
const FORK = { ict: 'M0 100C34 100 16 0 50 0H100', cra: 'M0 0C34 0 16 100 50 100H100' }
const PLAY_MS = 1800

/** The way from the step before, with its days on it. */
function Way({ step, fork }) {
  const open = step.state === 'in_progress'
  return (
    <span className={`xf-way${fork ? ` is-${fork}` : ''}`}>
      {fork ? <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d={FORK[fork]} /></svg> : <u aria-hidden="true">{open && <s />}</u>}
      {step.days != null && <em title={open ? 'Days until today' : 'Days from the step before'}>{plural(step.days, 'day')}{open && <span className="sr-only"> until today</span>}</em>}
    </span>
  )
}

/** One step: its place in the grid, its icon, its day. A press shows its
 * actions. The letters between ICT HQ and the results are points. */
function Step({ step, at, row, span = 1, fork, late, chosen, onChoose }) {
  const isLate = late && step.state === 'in_progress'
  const result = step.key.endsWith('_result')
  const point = step.isLetter && fork !== undefined
  return (
    <li className={['xf-step', STATE_CLASS[step.state], isLate && 'is-late', result && 'is-result', point && 'is-point'].filter(Boolean).join(' ')}
      style={{ '--at': at, '--span': span, gridColumn: at + 1, gridRow: row }} data-step={step.key}>
      {at > 0 && <Way step={step} fork={fork} />}
      <button type="button" aria-pressed={chosen === step.key} onClick={() => onChoose(step.key)}>
        <i>{!point && <Glyph name={result && step.state === 'done' ? 'tick' : step.icon} size={22} />}</i>
        <b>{step.name}</b>
        <small>{step.line}</small>
      </button>
    </li>
  )
}

/** The part of Modify record that holds a step's values. */
const PART = { on_air: 'site', assigned: 'dt', dt_done: 'dt', ict_result: 'ict', cra_result: 'cra' }

function Action({ action, at }) {
  const save = useSaveFile()
  const { icon, tone, text, by, villages, file } = action
  return (
    <li className={tone ? `is-${tone}` : undefined} style={{ '--at': at }}>
      <i><Glyph name={icon} size={tone ? 14 : 18} /></i>
      <span>
        <b title={text}><bdi>{text}</bdi></b>
        <small title={by || undefined}><time dateTime={action.at ?? undefined}>{formatGregorian(action.at) ?? 'No date'}</time>{villages > 0 && `, ${plural(villages, 'village')}`}{by && <bdi>{by}</bdi>}</small>
        {file && <button type="button" className="xp-letter" onClick={() => save(letterFileUrl(file), 'letter.pdf')}><Glyph name="file" size={14} />Open PDF</button>}
      </span>
    </li>
  )
}

/** The chosen step: who did what in it, from its first action to its last, and
 * what it waits for now. The list comes from the side the person moves to. */
function Stage({ step, col, way, firm, history, onModify }) {
  const actions = history.status === 'ready' ? stepActions(step, history.events) : []
  const open = step.state === 'in_progress'
  return (
    <div className="xf-stage" style={{ '--col': col, '--way': way }}>
      <span className="xf-mark" aria-hidden="true"><i /></span>
      <div key={step.key} role="region" aria-label={`Actions of ${step.name}`}>
        <div><h3>{step.name}</h3><p>{stepStory(step) || (firm ? <Fa>{firm}</Fa> : step.line)}</p>
          {onModify && PART[step.key] && step.state !== 'upcoming' && <button type="button" className="xp-letter" onClick={() => onModify(PART[step.key])}><Glyph name="edit" size={14} />Modify</button>}</div>
        {actions.length || open ? (
          <ol>
            {actions.map((action, i) => <Action key={i} action={action} at={i} />)}
            {open && <li className="is-open" style={{ '--at': actions.length }}><i><Glyph name="clock" size={16} /></i><span><b>Waiting now</b><small>{plural(step.days ?? 0, 'day')} until today</small></span></li>}
          </ol>
        ) : <span className="xf-none">{history.status === 'ready' ? step.state === 'upcoming' ? 'No actions yet' : 'No action is recorded in UEP' : history.status === 'error' ? 'The actions could not be loaded' : ''}</span>}
      </div>
    </div>
  )
}

const FIRM = { on_air: 'site_contractor' }

/** Goes through the steps by itself, one after the other, until the last. */
function usePlay(keys, choose) {
  const [at, setAt] = useState(null)
  const key = at == null ? null : keys[at]
  useEffect(() => {
    if (key == null) return undefined
    choose(key)
    const timer = setTimeout(() => setAt(at + 1 < keys.length ? at + 1 : null), PLAY_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the turn moves it
  }, [at, key])
  return { playing: at != null, play: () => setAt(0), stop: () => setAt(null) }
}

/** The journey from left to right: every step with the days between them, then
 * ICT and CRA side by side. Below, the actions of the chosen step; it opens on
 * the step that waits now. */
export default function SiteJourney({ record, history, onSsv, onModify }) {
  const { main, ict, cra, batch, isSent } = siteFlow(record)
  const late = record.status.late_days > 0
  const places = [...main.map((step, i) => [step, i]), [ict[0], 5], [ict[1], 7], [cra[0], 5], [cra[1], 6], [cra[2], 7]]
  const [{ chosen, way }, setChosen] = useState(() => ({ chosen: (places.find(([s]) => s.state === 'in_progress') ?? places.at(-1))[0].key, way: 1 }))
  const colOf = (key) => places.find(([s]) => s.key === key)[1]
  const choose = (key) => setChosen((last) => ({ chosen: key, way: colOf(key) < colOf(last.chosen) ? -1 : 1 }))
  const { playing, play, stop } = usePlay(places.filter(([s]) => s.state !== 'upcoming').map(([s]) => s.key), choose)
  const [step, at] = places.find(([s]) => s.key === chosen)
  const shared = { chosen, onChoose: (key) => { stop(); choose(key) } }
  return (
    <section className="ik-card xp-journey" aria-labelledby="xp-journey">
      <header>
        <h2 id="xp-journey">Journey</h2>
        <div className="xf-tools">
          <button type="button" className="xp-letter" onClick={playing ? stop : play}><Glyph name={playing ? 'stop' : 'play'} size={14} />{playing ? 'Stop' : 'Play from A to Z'}</button>
          {isSent && onSsv && <button type="button" className="xp-letter" onClick={onSsv}>{batch ? `Batch ${batch} letters` : 'SSV letters'}</button>}
        </div>
      </header>
      <div className="xf-scroll">
        <ol className="xf">
          {main.map((s, i) => <Step key={s.key} step={s} at={i} row="1 / 3" late={late} {...shared} />)}
          <Step step={ict[0]} at={5} row={1} fork="ict" {...shared} />
          <Step step={ict[1]} at={7} row={1} span={2} {...shared} />
          <Step step={cra[0]} at={5} row={2} fork="cra" {...shared} />
          <Step step={cra[1]} at={6} row={2} fork={null} {...shared} />
          <Step step={cra[2]} at={7} row={2} {...shared} />
        </ol>
        <Stage step={step} col={at} way={way} firm={record.general[FIRM[step.key]]} history={history} onModify={onModify} />
      </div>
    </section>
  )
}
