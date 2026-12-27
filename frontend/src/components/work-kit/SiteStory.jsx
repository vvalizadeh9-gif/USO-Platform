import { useLayoutEffect, useMemo, useRef } from 'react'
import Glyph from '../insights-kit/Glyph'
import { gregorianText } from '../DateText'
import { move } from './motion'
import { eventWords, storyBlocks } from './siteStory'
import '../../styles/site-story.css'

const FARSI = /[\u0600-\u06ff]/
const FIRST_DRAWN = 14

/** Text a person wrote, in its own direction and font. */
const Said = ({ children, className }) => (
  <p className={className} {...(FARSI.test(children) ? { lang: 'fa', dir: 'auto' } : {})}>{children}</p>
)

function Event({ event }) {
  const { icon, tone, title, note, by, aging } = eventWords(event)
  return (
    <li className={tone && `is-${tone}`}>
      <i><Glyph name={icon} size={14} /></i>
      <b>{title}</b>
      <time dateTime={event.at ?? undefined}>{gregorianText(event.at) ?? ''}</time>
      {note && <Said>{note}</Said>}
      {(by || aging) && <p className="is-by">{by && <bdi>{by}</bdi>}{by && aging && ', '}{aging}</p>}
    </li>
  )
}

/** A new site draws from the top down; for the same site only what is new
 * slides in, so a refresh moves nothing. */
function useDrawing(siteKey, count) {
  const ref = useRef(null)
  const drawn = useRef({ key: null, count: 0 })
  useLayoutEffect(() => {
    const before = drawn.current
    drawn.current = { key: siteKey, count }
    const fresh = before.key === siteKey ? Math.max(0, count - before.count) : FIRST_DRAWN
    ref.current.querySelectorAll('li').forEach((li, i) => {
      if (i < fresh) move(li, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 320, { delay: i * 45, fill: 'backwards' })
    })
  }, [siteKey, count])
  return ref
}

/**
 * Everything that happened to a site, newest first, one block per round, so
 * "rejected, fixed, checked again" reads as three steps (UEP-83).
 *
 * @param {{ siteKey: string | number, events: import('./siteStory').SiteEvent[], now?: string }} props
 *   now: where the site is, in words; the first line.
 */
export default function SiteStory({ siteKey, events, now }) {
  const ref = useDrawing(siteKey, events.length)
  const blocks = useMemo(() => storyBlocks(events), [events])
  return (
    <div ref={ref} className="ss-story">
      {now && <p className="ss-now"><b>Now</b>{now}</p>}
      {blocks.map((block, i) => (
        <section key={`${block.name}-${blocks.length - i}`}>
          <h3>{block.name}</h3>
          <ol>{block.events.map((event, j) => <Event key={`${event.kind}-${event.at}-${j}`} event={event} />)}</ol>
        </section>
      ))}
    </div>
  )
}
