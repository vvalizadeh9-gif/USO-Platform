import Glyph from '../../components/insights-kit/Glyph'
import { useRadioKeys } from './useRadioKeys'
import { useOpenSite } from './sitePanelContext'

/** The head of a card about one site: its code, words beside it, and the way
 * to its history. */
export function SiteHead({ site, history = false, children }) {
  const openSite = useOpenSite()
  return (
    <header className="dta-head">
      <h2>{site.site_code || `Site ${site.work_item_id}`}</h2>
      {children}
      {history && (
        <button type="button" className="ik-round is-end" aria-label={`History of ${site.site_code}`} title="History of this site" onClick={() => openSite(site)}>
          <Glyph name="history" />
        </button>
      )}
    </header>
  )
}

/** The part of a card that scrolls. */
export const CardBody = ({ label, children }) => <div className="wk-body dta-body" tabIndex={0} role="region" aria-label={label}>{children}</div>

/** A yellow notice with an icon: what somebody said about this site. */
export const Note = ({ icon, title, children }) => (
  <div className="dta-note" role="note"><Glyph name={icon} size={20} /><div><b>{title}</b>{children}</div></div>
)

/** One choice of a few, each on its own line. @param {{ label: string, options: string[], value: string, onChange: Function }} props */
export function Choices({ label, options, value, onChange }) {
  const onKeyDown = useRadioKeys()
  return (
    <div className="dta-choices" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option, i) => (
        <button key={option} type="button" role="radio" aria-checked={option === value} tabIndex={option === value || (!value && i === 0) ? 0 : -1} onClick={() => onChange(option)}>
          <i className="dta-dot" />{option}
        </button>
      ))}
    </div>
  )
}

/** The two buttons at the foot of a card. `back` may be left out; `isBackMain` when it is the one to expect. */
export function CardButtons({ back, main, isBackMain = false }) {
  const button = ({ label, busy, ...rest }, className) => <button type="button" className={className} aria-busy={busy || undefined} {...rest} disabled={rest.disabled || busy}>{label}</button>
  return <span className="dta-do is-wide">{back && button(back, isBackMain ? 'ik-main-button' : 'ik-second-button')}{button(main, isBackMain ? 'ik-second-button' : 'ik-main-button')}</span>
}
