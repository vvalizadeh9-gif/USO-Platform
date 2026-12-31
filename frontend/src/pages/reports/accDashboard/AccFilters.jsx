import { idOf, named, valueOf, yearOptions } from '../../../components/insights-kit/scopeOptions'
import { inEnglish } from '../../../lib/provinceNames'
import ListFilters from '../../explorer/ListFilters'
import { PLACES } from './useAcceptanceScope'

const noAll = (options) => options.slice(1)

/** One button that holds the year, the contractor and the place (UEP-123): the
 * province where ICT is shown, the CRA region where CRA is. One of the two at a
 * time, so choosing one takes the other off. */
export default function AccFilters({ data, isContractor, stream, scope, setYear, pick }) {
  const current = data?.today.year ? String(data.today.year) : ''
  const year = scope.year && scope.year !== current ? scope.year : ''
  const place = {
    province: { key: 'province', label: 'Province', all: 'All provinces', choices: () => noAll(named('', inEnglish(data?.provinces))) },
    region: { key: 'region', label: 'CRA region', all: 'All CRA regions', choices: () => (data?.cra_regions ?? []).map((name) => ({ value: name, label: name })) },
  }
  const fields = [
    { key: 'year', label: 'Year', all: current, none: current, choices: () => yearOptions(data?.today.year).filter(({ value }) => value !== current) },
    ...(isContractor ? [] : [{ key: 'contractor', label: 'Contractor', all: 'All contractors', choices: () => noAll(named('', data?.contractors)) }]),
    ...PLACES[stream].map((key) => place[key]),
  ]
  const filters = { year, contractor: valueOf(scope.contractorId), province: valueOf(scope.provinceId), region: scope.craRegion ?? '' }
  const change = (key, value) => {
    if (key === 'year') setYear(value || null)
    else if (key === 'region') pick({ craRegion: value || null, provinceId: null })
    else if (key === 'province') pick({ provinceId: idOf(value), craRegion: null })
    else pick({ contractorId: idOf(value) })
  }
  const clear = () => {
    pick({ provinceId: null, contractorId: null, craRegion: null })
    setYear(null)
  }
  return (
    <>
      {isContractor && data?.contractors[0] && <output className="ik-own" aria-label="Contractor">{data.contractors[0].name}</output>}
      <ListFilters fields={fields} filters={filters} hasLate={false} hint={year ? '' : current} isFiltered={Object.values(filters).some(Boolean)}
        count="" onChange={change} onClear={clear} clearLabel="Reset the filters" />
    </>
  )
}
