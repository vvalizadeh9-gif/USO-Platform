// The filters in force, one chip each (UEP-43b). Clicking a row adds a chip;
// every chip removes itself.
import Icon from '../../../components/Icon'
import { chipsOf } from './daybookModel'

export default function FilterChips({ filters, onRemove, onClear, empty }) {
  const chips = chipsOf(filters)
  return (
    <div className="dbk-chips" aria-label="Filters">
      {!chips.length && <span className="dbk-chips-none">{empty}</span>}
      {chips.map((c) => (
        <span key={c.key} className="dbk-chip">
          <span dir="auto">{c.label}</span>
          <button type="button" aria-label={c.aria} onClick={() => onRemove(c.key)}>
            <Icon name="close" size={16} />
          </button>
        </span>
      ))}
      {chips.length > 1 && <button type="button" className="dbk-link" onClick={onClear}>Clear all</button>}
    </div>
  )
}
