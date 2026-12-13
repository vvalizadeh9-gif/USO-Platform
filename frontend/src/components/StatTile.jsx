// The one stat tile of the Insights pages (UEP-50): a label with an optional
// status dot and "vs usual" delta, a 32px figure, a line under it, an optional
// share on the right and an optional 4px bar along the bottom. A number value
// counts up once (useCountUp); a node value (an export button, a figure with
// a unit) is drawn as given. With onClick the whole tile is the button.
import useCountUp from '../pages/home/useCountUp'
import '../styles/insights.css'

export default function StatTile({
  label, dot, value, sub, side, bar, delta, onClick, className = '', style, ...rest
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`uep-tile ${className}`.trim()}
      style={dot ? { '--tile-dot': dot, ...style } : style}
      onClick={onClick}
      {...rest}
    >
      <span className="uep-tile-label">
        {dot && <i aria-hidden="true" />}
        {label}
        {delta && <span className="uep-tile-delta" data-bad={delta.bad ? '' : undefined}>{delta.text}</span>}
      </span>
      <span className="uep-tile-value">{typeof value === 'number' ? <Figure value={value} /> : value}</span>
      {sub != null && <span className="uep-tile-sub">{sub}</span>}
      {side && <span className="uep-tile-side"><b>{side.value}</b><small>{side.caption}</small></span>}
      {bar != null && (
        <span className="uep-tile-bar" aria-hidden="true"><u style={{ width: `${Math.min(1, Math.max(0, bar)) * 100}%` }} /></span>
      )}
    </Tag>
  )
}

function Figure({ value }) {
  return useCountUp(value).toLocaleString('en-US')
}
