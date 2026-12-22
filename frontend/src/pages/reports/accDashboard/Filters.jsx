import Glyph from '../../../components/insights-kit/Glyph'
import SelectField from '../../../components/insights-kit/SelectField'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { FIRST_YEAR } from './model'

const UNITS = [{ value: 'villages', label: 'Villages' }, { value: 'sites', label: 'Sites' }]
const ALL = ''

/** Newest first, then all of them. */
function yearOptions(current) {
  const count = current ? current - FIRST_YEAR + 1 : 0
  const years = Array.from({ length: count }, (_, i) => String(current - i))
  return [...years.map((year) => ({ value: year, label: year })), { value: 'all', label: 'All years' }]
}
const named = (all, list = []) => [{ value: ALL, label: all }, ...list.map(({ id, name }) => ({ value: String(id), label: name }))]
const idOf = (value) => (value === ALL ? null : Number(value))
const valueOf = (id) => (id == null ? ALL : String(id))

/** Villages or sites, then year, contractor and province. A contractor's own
 * account reads its name instead of choosing one. */
export default function Filters({ data, isContractor, unit, scope, setUnit, setYear, pick, reset }) {
  const current = data?.today.year
  const year = scope.year ?? (current ? String(current) : undefined)
  const yearSet = scope.year != null && scope.year !== String(current)
  const changed = unit !== 'villages' || yearSet || scope.provinceId != null || scope.contractorId != null
  return (
    <>
      <WordSwitch label="Count" options={UNITS} value={unit} onChange={setUnit} />
      <SelectField label="Year" options={current ? yearOptions(current) : [{ value: year, label: year === 'all' ? 'All years' : year ?? 'Year' }]}
        value={year} onChange={setYear} changed={yearSet} />
      {isContractor
        ? data?.contractors[0] && <output className="ik-own" aria-label="Contractor">{data.contractors[0].name}</output>
        : (
          <SelectField label="Contractor" options={named('All contractors', data?.contractors)} value={valueOf(scope.contractorId)}
            onChange={(value) => pick({ contractorId: idOf(value) })} changed={scope.contractorId != null} />
        )}
      <SelectField label="Province" grow options={named('All provinces', data?.provinces)} value={valueOf(scope.provinceId)}
        onChange={(value) => pick({ provinceId: idOf(value) })} changed={scope.provinceId != null} />
      {changed && (
        <button type="button" className="ik-clear" aria-label="Reset the filters" title="Reset the filters" onClick={reset}>
          <Glyph name="close" size={18} />
        </button>
      )}
    </>
  )
}
