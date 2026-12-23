import { AppDrawing } from '../components/AppGlyph'

/** An app's colour tile with its white two-tone icon, the one Home draws. */
export default function AppTile({ app, size = 36 }) {
  return (
    <span className="uep-app-tile" style={{ '--tile-size': `${size}px`, '--glyph-app': `var(${app.color})` }} aria-hidden="true">
      <AppDrawing id={app.id} />
    </span>
  )
}
