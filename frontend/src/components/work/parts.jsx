// Small pieces the work pages that are not on the design system yet share
// (UEP-06 §4, §5.3).
import Icon from '../Icon'

/** Persian data -- a province, contractor or village name, a field note --
 * isolated and set in Vazirmatn. Renders "—" for nothing. */
export function Fa({ children, className = '' }) {
  if (children == null || children === '') return <span className="uw-none">—</span>
  return (
    <bdi dir="rtl" lang="fa" className={`uw-fa ${className}`.trim()}>
      {children}
    </bdi>
  )
}

/** "Couldn't load {step}." with Retry, inside the card. */
export function StepError({ stepName, onRetry }) {
  return (
    <div className="uw-state" role="alert">
      <span className="uw-state-icon is-error"><Icon name="warning--alt" size={20} /></span>
      <b>Couldn't load {stepName}.</b>
      <button type="button" className="uw-btn" onClick={onRetry}>Retry</button>
    </div>
  )
}

/** Home's card: it starts with its tool bar (tools left, description right)
 * over a body that scrolls inside (UEP-31 §1.4: no stage strip). `panelProps`
 * make it the strip's tab panel. */
export function WorkListCard({ tools, description, children, foot, className = '', busy, ...panelProps }) {
  return (
    <section className={`uw-card ${className}`.trim()} aria-busy={busy || undefined} {...panelProps}>
      <header className="uw-card-bar">
        <div className="uw-card-tools">{tools}</div>
        {description && <p className="uw-card-desc">{description}</p>}
      </header>
      <div className="uw-card-body">{children}</div>
      {foot}
    </section>
  )
}
