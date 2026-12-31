import LineArt from '../art/LineArt'
import { GLYPHS } from './glyphs'

/** A line icon of the Insights pages. Decorative: a name is always beside it
 * or in the button's label. */
export default function Glyph({ name, size = 20 }) {
  const glyph = GLYPHS[name]
  const own = typeof glyph === 'object'
  return (
    <svg className="ik-glyph" width={size} height={size} viewBox={own ? '0 0 32 32' : '0 0 256 256'} fill="currentColor" aria-hidden="true" focusable="false">
      {own ? <LineArt icon={glyph} size={size} /> : <path d={glyph} />}
    </svg>
  )
}
