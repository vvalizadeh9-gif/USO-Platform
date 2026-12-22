import { forwardRef, useId } from 'react'
import Glyph from './Glyph'

/** One white card of an Insights page. `area` is its place on the board;
 * `tools` stands at the right of the title. */
export default function InsightsCard({ area, title, sub, beside, tools, children }) {
  const id = useId()
  return (
    <section className={`ik-card is-${area}`} aria-labelledby={id}>
      <header>
        <div>
          <h2 id={id}>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {beside}
        {tools && <div className="ik-tools">{tools}</div>}
      </header>
      {children}
    </section>
  )
}

/** A round button in a card's title row: opens the details, or steps. */
export const RoundButton = forwardRef(function RoundButton({ glyph, label, ...rest }, ref) {
  return (
    <button ref={ref} type="button" className="ik-round" aria-label={label} title={label} {...rest}>
      <Glyph name={glyph} size={18} />
    </button>
  )
})

/** The names of the marks in a chart: [{ mark, label }]. */
export function Legend({ items }) {
  return (
    <p className="ik-legend">
      {items.map(({ mark, label }) => <span key={mark}><i className={`ik-key is-${mark}`} />{label}</span>)}
    </p>
  )
}
