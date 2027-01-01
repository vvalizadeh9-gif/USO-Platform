import CountUp from '../../../components/insights/CountUp'

/** One bar cut into the parts of a whole. The tiles above it say the numbers. */
function SplitBar({ parts }) {
  return (
    <span className="db-split" aria-hidden="true">
      {parts.map((part) => <i key={part.tone} className={`db-${part.tone}`} style={{ flexGrow: part.n }} />)}
    </span>
  )
}

function Tile({ id, name, tone, sites, unit, villages, share, of, now, sign, label, onOpen }) {
  return (
    <button type="button" className="db-tile" data-testid={`total-${id}`} data-sign={sign || undefined} aria-label={label} onClick={() => onOpen(id)}>
      <span className="db-name">{tone && <i className={`db-${tone}`} />}<b>{name}</b></span>
      <span className="db-figure"><strong><CountUp value={sites} once={`${window.location.pathname}:${id}`} /></strong> <span>{unit}</span>{share != null && <b>{share}%</b>}</span>
      <span className="db-second"><span>{villages}</span><span>{now ? 'now' : share != null && of}</span></span>
    </button>
  )
}

/** The totals (UEP-122): two cards on the page's 1/3 and 2/3, each with one bar
 * for all its tiles. A tile opens the sites behind it. */
export default function Tiles({ lead, pending, bars, onOpen }) {
  const card = (area, tiles, parts) => (
    <div className={`ik-card db-totals-${area}`}>
      <div className="db-tiles" style={{ '--n': tiles.length }}>
        {tiles.map(({ key, ...tile }) => <Tile key={key} id={key} {...tile} onOpen={onOpen} />)}
      </div>
      {parts && <SplitBar parts={parts} />}
    </div>
  )
  return (
    <section className="db-totals" aria-label="Totals">
      {card('lead', lead, bars.lead)}
      {card('pending', pending, bars.pending)}
    </section>
  )
}
