/** A bar in parts; every part moves from its old share to the new one
 * (UEP-83). The numbers beside it say the same, so it is hidden from screen
 * readers. @param {{ parts: { tone: string, count: number }[] }} props */
export default function SplitBar({ parts }) {
  return (
    <span className="dta-split" aria-hidden="true">
      {parts.map(({ tone, count }) => <i key={tone} className={`is-${tone}${count ? '' : ' is-empty'}`} style={{ flexGrow: count }} />)}
    </span>
  )
}
