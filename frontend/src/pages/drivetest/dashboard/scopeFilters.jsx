// The dashboards' scope as the page header's one filter button (UEP-47):
// Year, Count by, Province and Contractor as pill groups, and the summary
// "1405 · Villages · All provinces · All contractors" with the values that
// differ from the defaults in bold. Shared by Drive Test and Acceptance.
import { Fragment } from 'react'

const UNIT_LABEL = { sites: 'Sites', villages: 'Villages' }

/**
 * @param {object} p
 * @param {{ year: string, provinceId: number|null, contractorId: number|null }} p.scope  the shown scope
 * @param {string} p.currentYear  the default year
 * @param {string[]} p.years  newest first
 * @param {string[]} p.units  the default unit first
 * @param {boolean} p.showContractor  false when the contractor is fixed
 */
export function scopeFilters({ data, scope, setScope, unit, setUnit, years, units, currentYear, showContractor }) {
  const provinces = data?.provinces ?? []
  const contractors = data?.contractors ?? []
  const groups = [
    {
      id: 'year',
      label: 'Year',
      options: [...years.map((y) => ({ value: y, label: y })), { value: 'all', label: 'All years' }],
      value: scope.year,
      onChange: (year) => setScope({ year }),
    },
    {
      id: 'unit',
      label: 'Count by',
      options: units.map((u) => ({ value: u, label: UNIT_LABEL[u] })),
      value: unit,
      onChange: setUnit,
    },
    {
      id: 'province',
      label: 'Province',
      options: [{ value: null, label: 'All provinces' }, ...provinces.map((p) => ({ value: p.id, label: p.name }))],
      value: scope.provinceId ?? null,
      onChange: (provinceId) => setScope({ provinceId }),
    },
  ]
  if (showContractor) {
    groups.push({
      id: 'contractor',
      label: 'Drive test contractor',
      options: [{ value: null, label: 'All contractors' }, ...contractors.map((c) => ({ value: c.id, label: c.name }))],
      value: scope.contractorId ?? null,
      onChange: (contractorId) => setScope({ contractorId }),
    })
  }
  const parts = [
    { text: scope.year === 'all' ? 'All years' : scope.year, changed: Boolean(currentYear) && scope.year !== currentYear },
    { text: UNIT_LABEL[unit], changed: unit !== units[0] },
    { text: provinces.find((p) => p.id === scope.provinceId)?.name ?? 'All provinces', changed: scope.provinceId != null },
  ]
  if (showContractor) {
    parts.push({ text: contractors.find((c) => c.id === scope.contractorId)?.name ?? 'All contractors', changed: scope.contractorId != null })
  }
  const summary = parts.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && ' · '}
      {p.changed ? <b>{p.text}</b> : p.text}
    </Fragment>
  ))
  const reset = () => {
    setScope({ year: null, provinceId: null, contractorId: null })
    setUnit(units[0])
  }
  return { filterGroups: groups, filterSummary: summary, onResetFilters: reset }
}
