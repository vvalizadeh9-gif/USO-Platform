import Glyph from '../../../components/insights-kit/Glyph'
import SelectField from '../../../components/insights-kit/SelectField'
import { SPANS, WORKS, isChanged, isFiltered, monthChange, monthKey, monthOptions } from './model'

/**
 * Period and Month, and a cross that puts them back.
 *
 * @param {{ view: object, months: { first: object, open: object }, onChange: (next: object) => void, onClear: () => void }} props
 *   months: the first month with data and the open one.
 */
export default function RankingFilters({ view, months, onChange, onClear }) {
  const chosen = view.month ? view : months.open
  const setMonth = (key) => onChange(monthChange(key, months))
  return (
    <div className="rank-filters">
      <SelectField label="Period" options={SPANS} value={view.span} changed={isChanged(view, 'span')} onChange={(span) => onChange({ span })} />
      <SelectField label="Month" options={monthOptions(months, chosen)} value={monthKey(chosen)} changed={isChanged(view, 'month')} onChange={setMonth} />
      {isFiltered({ ...view, work: WORKS[0].value }) && (
        <button type="button" className="ik-clear" aria-label="Clear the filters" title="Clear the filters" onClick={onClear}>
          <Glyph name="close" size={18} />
        </button>
      )}
    </div>
  )
}
