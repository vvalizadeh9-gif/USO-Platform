import { GLYPHS } from './glyphs'

/** A line icon of the Insights pages. Decorative: a name is always beside it
 * or in the button's label. */
export default function Glyph({ name, size = 20 }) {
  return (
    <svg className="ik-glyph" width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={GLYPHS[name]} />
    </svg>
  )
}
