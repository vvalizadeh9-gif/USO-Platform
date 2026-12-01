/** The requested technologies as tiles: the site passport's, used wherever a
 * site's technology is shown the same way. Styled by explorer.css. */
export default function TechTiles({ technologies, className = '' }) {
  if (!technologies?.length) return <span className="exp-none">—</span>
  return (
    <span className={`exp-techs ${className}`.trim()} role="group" aria-label={`Requested technology: ${technologies.join(', ')}`}>
      {technologies.map((t) => <span key={t} className="exp-tech">{t}</span>)}
    </span>
  )
}
