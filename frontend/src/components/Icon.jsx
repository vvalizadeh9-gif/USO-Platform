// A line icon, coloured by `currentColor` so CSS recolours it with `color`.
// Decorative unless given a `label`, in which case it is announced as an image.
import { glyphFor } from './icons'
import LineArt from './art/LineArt'

/**
 * @param {{ name: import('./icons').IconName, size?: number, label?: string, className?: string }} props
 */
export default function Icon({ name, size = 16, label, className, style }) {
  const glyph = glyphFor(name)
  const own = typeof glyph !== 'string'
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={own ? '0 0 32 32' : '0 0 256 256'}
      width={size}
      height={size}
      fill="currentColor"
      focusable="false"
      className={className}
      style={style}
      data-icon={name}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {own ? <LineArt icon={glyph} size={size} /> : <path d={glyph} />}
    </svg>
  )
}
