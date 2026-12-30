import Glyph from '../../../../components/insights-kit/Glyph'

/** A line that opens its list; plain where there is none. */
const Press = ({ isOn, onPick, className = '', children }) => (onPick ? <button type="button" className={className} aria-pressed={isOn} onClick={onPick}>{children}</button> : <div className={className}>{children}</div>)

/** One line under its group: a name, and its number or numbers. */
export const Rung = ({ name, tone, title, isOn, onPick, children }) => (
  <li className={tone && `is-${tone}`} title={title}><Press isOn={isOn} onPick={onPick}><i aria-hidden="true" /><span>{name}</span>{children}</Press></li>
)

/** A group of the list on the left: its total on top, its lines below. */
export function Rungs({ id, icon, name, note, isOn, onPick, total, children }) {
  return (
    <section className={`wc-rungs is-${id}`}>
      <Press className="wc-rungs-head" isOn={isOn} onPick={onPick}><Glyph name={icon} size={18} /><span>{name}{note && <small>{note}</small>}</span>{total}</Press>
      {children}
    </section>
  )
}
