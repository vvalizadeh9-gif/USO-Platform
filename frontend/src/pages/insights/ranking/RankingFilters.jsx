import Glyph from '../../../components/insights-kit/Glyph'
import SelectField from '../../../components/insights-kit/SelectField'
import { SPANS, WORKS, isChanged, isFiltered, monthKey, monthOptions } from './model'

/**
 * Work, Period and Month, and a cross that puts them back.
 *
 * @param {{ view: object, months: { first: object, open: object }, onChange: (next: object) => void, onClear: () => void }} props
 *   months: the first month with data and the open one.
 */
export default function RankingFilters({ view, months, onChange, onClear }) {
  const chosen = view.month ? view : months.open
  const setMonth = (key) => {
    const [year, month] = key.split('-').map(Number)
    onChange(key === monthKey(months.open) ? { year: null, month: null } : { year, month })
  }
  return (
    <div className="rank-filters">
      <SelectField label="Work" options={WORKS} value={view.work} changed={isChanged(view, 'work')} onChange={(work) => onChange({ work })} />
      <SelectField label="Period" options={SPANS} value={view.span} changed={isChanged(view, 'span')} onChange={(span) => onChange({ span })} />
      <SelectField label="Month" options={monthOptions(months, chosen)} value={monthKey(chosen)} changed={isChanged(view, 'month')} onChange={setMonth} />
      {isFiltered(view) && (
        <button type="button" className="ik-clear" aria-label="Clear the filters" title="Clear the filters" onClick={onClear}>
          <Glyph name="close" size={18} />
        </button>
      )}
    </div>
  )
}
