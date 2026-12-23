import '../../styles/work-kit.css'

/**
 * A card of a work page (UEP-82): what is at its top and its foot stays in
 * view, and only the middle scrolls.
 *
 * @param {{ label?: string, labelledBy?: string, className?: string, head?: React.ReactNode,
 *   foot?: React.ReactNode, cardRef?: React.RefObject<HTMLElement>, children: React.ReactNode }} props
 */
export default function WorkCard({ label, labelledBy, className = '', head, foot, cardRef, children }) {
  return (
    <section ref={cardRef} className={`ik-card wk-card ${className}`.trim()} aria-label={label} aria-labelledby={labelledBy}>
      {head}
      {children}
      {foot && <footer className="wk-foot">{foot}</footer>}
    </section>
  )
}

/** Nothing to show: why, and the way out when there is one. */
export function EmptyNote({ icon, title, children }) {
  return <div className="wk-empty">{icon}<b>{title}</b>{children}</div>
}
