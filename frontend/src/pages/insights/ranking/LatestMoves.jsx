// "Latest moves": this frame's rank changes and one leader line per group, as
// one static line under the board. Nothing scrolls (UEP-51).

function Line({ event }) {
  return (
    <span className="rk-event">
      <span data-tone={event.tone} aria-hidden="true">{event.glyph}</span>
      {event.text}
    </span>
  )
}

export default function LatestMoves({ events }) {
  return (
    <div className="rk-ticker">
      <span className="rk-ticker-label">Latest moves</span>
      <div className="rk-ticker-view" role="group" aria-label="Latest moves">
        {events.slice(0, 3).map((e) => <Line key={e.key} event={e} />)}
      </div>
    </div>
  )
}
