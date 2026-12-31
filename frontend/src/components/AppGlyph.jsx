import AppArt, { hasArt } from './art/AppArt'

/**
 * An app's icon in full colour: the same drawing on Home, in the side bars, in
 * the app launcher and on a phone. Nothing for an app without a drawing.
 */
export function AppDrawing({ id }) {
  return hasArt(id) ? <AppArt id={id} /> : null
}

/**
 * An app's icon on Home and in the side bar. Decorative: the app's name is
 * always beside it.
 *
 * @param {{ app: { id: string } }} props
 */
export default function AppGlyph({ app }) {
  return <span className="uh-tile" aria-hidden="true"><AppDrawing id={app.id} /></span>
}
