import Glyph from './Glyph'
import SelectField from './SelectField'
import WordSwitch from './WordSwitch'
import { inEnglish } from '../../lib/provinceNames'
import { UNIT_NAMES, idOf, named, valueOf, yearOptions } from './scopeOptions'

/** Villages or sites (`units`, the default first), then year, contractor and
 * province. A contractor's own account reads its name instead of choosing one.
 * The rest is `usePageScope`. */
export default function ScopeFilters({ data, isContractor, units, unit, scope, setUnit, setYear, pick, reset }) {
  const current = data?.today.year
  const year = scope.year ?? (current ? String(current) : undefined)
  const yearSet = scope.year != null && scope.year !== String(current)
  const changed = unit !== units[0] || yearSet || scope.provinceId != null || scope.contractorId != null
  return (
    <>
      <WordSwitch label="Count" options={units.map((value) => ({ value, label: UNIT_NAMES[value] }))} value={unit} onChange={setUnit} />
      <SelectField label="Year" options={current ? yearOptions(current) : [{ value: year, label: year === 'all' ? 'All years' : year ?? 'Year' }]}
        value={year} onChange={setYear} changed={yearSet} />
      {isContractor
        ? data?.contractors[0] && <output className="ik-own" aria-label="Contractor">{data.contractors[0].name}</output>
        : (
          <SelectField label="Contractor" options={named('All contractors', data?.contractors)} value={valueOf(scope.contractorId)}
            onChange={(value) => pick({ contractorId: idOf(value) })} changed={scope.contractorId != null} />
        )}
      <SelectField label="Province" grow options={named('All provinces', inEnglish(data?.provinces))} value={valueOf(scope.provinceId)}
        onChange={(value) => pick({ provinceId: idOf(value) })} changed={scope.provinceId != null} />
      {changed && (
        <button type="button" className="ik-clear" aria-label="Reset the filters" title="Reset the filters" onClick={reset}>
          <Glyph name="close" size={14} />
        </button>
      )}
    </>
  )
}
