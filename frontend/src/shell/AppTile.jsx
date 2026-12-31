import { AppDrawing } from '../components/AppGlyph'

/** An app's icon at a given size: the one Home draws. */
export default function AppTile({ app, size = 36 }) {
  return (
    <span className="uep-app-tile" style={{ '--tile-size': `${size}px` }} aria-hidden="true">
      <AppDrawing id={app.id} />
    </span>
  )
}
