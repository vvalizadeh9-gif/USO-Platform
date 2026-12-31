import { useEffect, useRef } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import { formatGregorian } from '../../lib/dates'
import { provinceName } from '../../lib/provinceNames'
import { plural } from './explorerModel'
import { blocksOf, describe, ofVillage } from './historyModel'
import LetterButton from './LetterButton'

const LAST_IN_TURN = 16
const told = (change, value) => (change.name === 'Province' ? provinceName(value) : value)

function EventLine({ event, index, inVillage, letter, onLetter }) {
  const { icon, tone, text, by } = describe(event)
  const { villages } = event
  const where = inVillage || !villages.length ? null : villages.length === 1 ? villages[0].code : plural(villages.length, 'village')
  return (
    <li className={tone ? `is-${tone}` : undefined} style={{ '--at': Math.min(index, LAST_IN_TURN) }}>
      <i><Glyph name={icon} size={tone ? 14 : 18} /></i>
      <b>{text}</b>
      <time dateTime={event.at ?? undefined}>{formatGregorian(event.at) ?? 'No date'}</time>
      <p>
        <span dir="auto">{by}</span>
        {where && <small>{where}</small>}
        {letter ? <LetterButton letter={letter} onOpen={onLetter} /> : event.letter && <small dir="ltr">{event.letter.number}</small>}
      </p>
      {event.changes?.length > 0 && (
        <div className="xp-corrected">
          <ul>{event.changes.map((c) => <li key={c.name}><b>{c.name}</b> <s dir="auto">{told(c, c.from)}</s> to <em dir="auto">{told(c, c.to)}</em></li>)}</ul>
          <q dir="auto">{event.reason}</q>
        </div>
      )}
    </li>
  )
}

/** Back from a letter: the same place, on the same letter. */
function useReturn(ref, back, ready) {
  useEffect(() => {
    if (!back || !ready) return undefined
    const frame = requestAnimationFrame(() => {
      const box = ref.current?.closest('.ik-drawer-body')
      if (box) box.scrollTop = back.top
      ref.current?.querySelector(`[data-letter="${CSS.escape(back.letter)}"]`)?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [ref, back, ready])
}

/**
 * Which user did what, from the beginning to today. `village` keeps the lines
 * of one village; `now` is the last line while the site is open.
 */
export default function SiteHistory({ history, village, letters, now, isLate, back, onLetter }) {
  const ref = useRef(null)
  const ready = history.status === 'ready'
  useReturn(ref, back, ready)
  if (history.status === 'error') return <InsightsFailed what="The history" onRetry={history.retry} />
  if (!ready) return <p role="status">Loading the history</p>
  let index = 0
  return (
    <div ref={ref} className={`xp-story${back ? '' : ' is-told'}`}>
      {blocksOf(ofVillage(history.events, village)).map((block, i) => (
        <section key={i}>
          <h3>{block.name}</h3>
          <ol>
            {block.events.map((event, k) => (
              <EventLine key={k} event={event} index={index++} inVillage={Boolean(village)}
                letter={letters.find((l) => l.id === event.letter?.id)}
                onLetter={(id) => onLetter(id, ref.current.closest('.ik-drawer-body')?.scrollTop ?? 0)} />
            ))}
          </ol>
        </section>
      ))}
      {now && <p className={`xp-now${isLate ? ' is-late' : ''}`}><b>Now</b><span>{now}</span></p>}
    </div>
  )
}
