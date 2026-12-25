import { useCallback, useRef, useState } from 'react'
import { useShowTip } from '../../../components/insights-kit/tip'
import { useEscape } from '../../../components/insights-kit/useEscape'
import { fmtCount } from '../../../components/insights-kit/format'
import { boxOf, pointOf } from '../../../lib/pageZoom'
import { shareText } from './model'

/** Half the tooltip, so that it hangs under the pointer. */
const HALF = 110
const ALL = -1

/** The tooltip of a gap's squares: every part with its number and share. It
 * follows the mouse and lights one part; with the keyboard it names them all.
 * @returns {{ lit: number, squares: object, tile: object }} handlers for the two */
export function usePartsTip(parts, base) {
  const show = useShowTip()
  const boxRef = useRef(null)
  const [lit, setLit] = useState(null)

  const clear = useCallback(() => {
    setLit(null)
    show(null)
  }, [show])
  useEscape(lit !== null, clear)

  const open = (part, x) => {
    const { top, bottom, left } = boxOf(boxRef.current)
    const rows = parts.filter(({ n }) => n > 0).map((p) => ({
      label: p.label, mark: p.mark, value: fmtCount(p.n), share: shareText(p.n, base), dim: part !== ALL && parts[part] !== p,
    }))
    setLit(part)
    show({ top, bottom, left: x === undefined ? left : x - HALF }, { rows, under: true })
  }

  return {
    lit: lit ?? ALL,
    squares: {
      ref: boxRef,
      onPointerMove: (e) => {
        const part = Number(e.target.dataset?.part ?? NaN)
        if (base > 0 && !Number.isNaN(part) && part !== lit) open(part, pointOf(e).x)
      },
      onPointerLeave: clear,
    },
    tile: {
      onFocus: (e) => { if (e.currentTarget.matches(':focus-visible')) open(ALL) },
      onBlur: clear,
    },
    clear,
  }
}
