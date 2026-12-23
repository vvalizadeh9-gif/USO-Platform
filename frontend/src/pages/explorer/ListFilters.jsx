import Glyph from '../../components/insights-kit/Glyph'
import SelectField from '../../components/insights-kit/SelectField'
import { filterFieldsFor } from './listModel'

/** One filter. Until something is chosen the field reads its own name. */
function FilterField({ field, options, value, onChange }) {
  const choices = [{ value: '', label: field.all }, ...field.choices(options)]
  return (
    <SelectField label={field.label} changed={Boolean(value)} value={value || null} placeholder={field.label}
      options={choices} onChange={onChange} />
  )
}

export default function ListFilters({ options, filters, isContractor, isFiltered, onChange, onClear }) {
  return (
    <div className="ik-filters" role="group" aria-label="Filters">
      {filterFieldsFor(isContractor).map((field) => (
        <FilterField key={field.key} field={field} options={options} value={filters[field.key]}
          onChange={(value) => onChange(field.key, value)} />
      ))}
      <button type="button" className="xp-late-only" aria-pressed={Boolean(filters.late)}
        onClick={() => onChange('late', filters.late ? '' : 'true')}>Late only</button>
      {isFiltered && (
        <button type="button" className="ik-clear" aria-label="Clear search and filters" title="Clear search and filters" onClick={onClear}>
          <Glyph name="close" size={18} />
        </button>
      )}
    </div>
  )
}
