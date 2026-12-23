/** The share of every status under the numbers. The numbers say the same, so
 * it is hidden from screen readers. */
export default function ShareBar({ parts }) {
  return (
    <div className="wk-share" aria-hidden="true">
      {parts.map(({ key, tone, count }) => (
        <i key={key} className={`is-${tone}${count ? '' : ' is-empty'}`} style={{ flexGrow: count }} />
      ))}
    </div>
  )
}
