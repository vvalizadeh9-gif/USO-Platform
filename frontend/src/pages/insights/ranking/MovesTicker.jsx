// "Latest moves": this frame's rank changes and one leader line per group,
// scrolling along the bottom. It stops when the board is paused and on hover
// or focus; with reduced motion it is one static line.
import { useState } from 'react'
import { prefersReducedMotion } from '../shared/model'

function Line({ event }) {
  return (
    <span className="rk-event">
      <span data-tone={event.tone} aria-hidden="true">{event.glyph}</span>
      {event.text}
    </span>
  )
}

export default function MovesTicker({ events, playing }) {
  const [held, setHeld] = useState(false)
  const still = prefersReducedMotion()
  const running = playing && !held && !still
  return (
    <div className="rk-ticker">
      <span className="rk-ticker-label">Latest moves</span>
      <div className="rk-ticker-view" tabIndex={0} role="group" aria-label="Latest moves"
        onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
        {still ? (
          <div className="rk-ticker-track" data-still="">
            {events.slice(0, 3).map((e) => <Line key={e.key} event={e} />)}
          </div>
        ) : (
          <div className="rk-ticker-track" data-running={running ? '' : undefined}>
            {[...events, ...events].map((e, i) => <Line key={`${e.key}:${i}`} event={e} />)}
          </div>
        )}
      </div>
    </div>
  )
}
