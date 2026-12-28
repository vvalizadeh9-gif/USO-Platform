import { memo } from 'react'

/** One bar, split by part. `lit` is the part that stays bright. */
function Squares({ parts, lit }) {
  return (
    <span className="gaps-bar" aria-hidden="true">
      {parts.map((part, i) => part.n > 0 && <i key={part.mark} data-part={i} className={`is-${part.mark}${lit >= 0 && lit !== i ? ' is-dim' : ''}`} style={{ flexGrow: part.n }} />)}
    </span>
  )
}

export default memo(Squares)
