import { useState } from 'react'
import TotalCard from './TotalCard'

/** Where each part sits in its parent, in percent of the parent. */
function placed(parts) {
  const all = parts.reduce((sum, part) => sum + part.percent, 0) || 1
  let from = 0
  return parts.map((part) => {
    const start = from
    from += part.percent
    return { ...part, span: [(start / all) * 100, (from / all) * 100] }
  })
}

/**
 * The totals of a page in one row: the leading cards, then one total with its
 * parts in a card of their own. `linked` writes the parts as a sum (= and +)
 * and lights a part in the total while it is pointed at; it is off when the
 * parts do not add up to the total (a past year).
 *
 * Each card is TotalCard's props plus a `key`.
 */
export default function TotalsRow({ lead, whole, parts, linked, onOpen, thin = false }) {
  const [pointed, setPointed] = useState(null)
  const shown = linked ? placed(parts) : parts
  const lit = shown.find((part) => part.key === pointed)?.span ?? null
  const card = ({ key, span: _span, ...props }, extra) => (
    <TotalCard key={key} thin={thin} data-testid={`total-${key}`} {...props} {...extra} onClick={() => onOpen(key)} />
  )
  const point = (key) => (linked ? {
    onMouseEnter: () => setPointed(key), onMouseLeave: () => setPointed(null),
    onFocus: () => setPointed(key), onBlur: () => setPointed(null),
  } : {})
  return (
    <section className={`ik-totals${thin ? ' is-thin' : ''}`} data-parts={parts.length} style={{ '--parts': parts.length }} aria-label="Totals">
      {lead.map((total) => card(total, { className: 'is-lead' }))}
      <div className={`ik-total-group${linked ? ' is-linked' : ''}`}>
        {card(whole, { lit })}
        <div className="ik-total-parts">
          {shown.map((part, i) => card(part, { ...point(part.key), sign: linked ? (i ? '+' : '=') : undefined }))}
        </div>
      </div>
    </section>
  )
}
