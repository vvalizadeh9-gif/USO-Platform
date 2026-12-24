import { AppDrawing } from '../../components/AppGlyph'
import Glyph from '../../components/insights-kit/Glyph'
import StatusIcon from '../../components/insights-kit/StatusIcon'
import { LINES } from './lines'

/** A line icon: the computer's own, or one of the few only a phone needs.
 * Decorative: its button has a name. */
export default function Symbol({ name, size = 24 }) {
  if (!LINES[name]) return <Glyph name={name} size={size} />
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={LINES[name]} />
    </svg>
  )
}

/**
 * An icon on its tile, drawn as on the computer.
 * @param {{ app?: string, status?: string, line?: string, tone?: string, solid?: boolean }} props
 *   app: an app's drawing; status: one of StatusIcon; line: a line icon.
 *   tone: a class of phone.css, the colour; solid: white on that colour.
 */
export function Tile({ app, status, line, tone = 'soft', solid = false }) {
  return (
    <span className={`pn-glyph is-${tone}${solid ? ' is-solid' : ''}`} aria-hidden="true">
      {app && <AppDrawing id={app} />}
      {status && <StatusIcon name={status} />}
      {line && <Symbol name={line} size={22} />}
    </span>
  )
}
