import { memo } from 'react'
import { squaresOf } from './model'

const STEP = 10
const SIDE = 8.4
const EDGE = (STEP - SIDE) / 2

/** Squares of `size` villages, filled column by column. `lit` is the part that stays bright. */
function Squares({ parts, size, rows, lit }) {
  const rest = parts.length - 1
  return (
    <svg viewBox={`0 0 ${(100 / rows) * STEP} ${rows * STEP}`} aria-hidden="true">
      {squaresOf(parts, size).map((part, i) => {
        const column = Math.floor(i / rows)
        const mark = `is-${parts[part].mark}${lit >= 0 && lit !== part ? ' is-dim' : ''}`
        return (
          <rect key={i} data-part={part} className={mark} style={part === rest ? undefined : { '--at': column }}
            x={column * STEP + EDGE} y={(i % rows) * STEP + EDGE} width={SIDE} height={SIDE} rx="2" />
        )
      })}
    </svg>
  )
}

export default memo(Squares)
