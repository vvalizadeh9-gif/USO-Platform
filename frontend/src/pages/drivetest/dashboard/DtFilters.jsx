import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { amount } from '../../../components/insights-kit/format'
import { UNIT_NAMES, idOf, named, valueOf, yearOptions } from '../../../components/insights-kit/scopeOptions'
import { inEnglish } from '../../../lib/provinceNames'
import ListFilters from '../../explorer/ListFilters'

const noAll = (options) => options.slice(1)

/** Sites or villages, and one button that holds the year, the contractor and the
 * province (UEP-122). A contractor's own account reads its name beside it. */
export default function DtFilters({ data, isContractor, units, unit, scope, setUnit, setYear, pick }) {
  const current = data?.today.year ? String(data.today.year) : ''
  const year = scope.year && scope.year !== current ? scope.year : ''
  const fields = [
    { key: 'year', label: 'Year', all: current, none: current, choices: () => yearOptions(data?.today.year).filter(({ value }) => value !== current) },
    ...(isContractor ? [] : [{ key: 'contractor', label: 'Contractor', all: 'All contractors', choices: () => noAll(named('', data?.contractors)) }]),
    { key: 'province', label: 'Province', all: 'All provinces', choices: () => noAll(named('', inEnglish(data?.provinces))) },
  ]
  const filters = { year, contractor: valueOf(scope.contractorId), province: valueOf(scope.provinceId) }
  const change = (key, value) => (key === 'year' ? setYear(value || null) : pick({ [`${key}Id`]: idOf(value) }))
  const clear = () => {
    pick({ provinceId: null, contractorId: null })
    setYear(null)
  }
  return (
    <>
      <WordSwitch label="Count" options={units.map((value) => ({ value, label: UNIT_NAMES[value] }))} value={unit} onChange={setUnit} />
      {isContractor && data?.contractors[0] && <output className="ik-own" aria-label="Contractor">{data.contractors[0].name}</output>}
      <ListFilters fields={fields} filters={filters} hasLate={false} hint={year ? '' : current} isFiltered={Object.values(filters).some(Boolean)}
        count={data ? amount(data.totals.on_air, 'sites') : ''} onChange={change} onClear={clear} clearLabel="Reset the filters" />
    </>
  )
}
