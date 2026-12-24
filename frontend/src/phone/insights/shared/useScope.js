import { useMemo } from 'react'
import { ALL, UNIT_NAMES, idOf, named, yearOptions } from '../../../components/insights-kit/scopeOptions'
import { inEnglish } from '../../../lib/provinceNames'
import { changed, useSearch } from '../../shell/history'

/**
 * What Drive test and Acceptance show: the computer's filters, all kept in the
 * address (`?unit=&year=&month=&contractor=&province=`).
 * @param {string[]} units the page's own first
 */
export function useScope(units) {
  const [params, write] = useSearch()
  const unit = units.includes(params.get('unit')) ? params.get('unit') : units[0]
  const year = params.get('year') ?? undefined
  const provinceId = idOf(params.get('province') ?? ALL), contractorId = idOf(params.get('contractor') ?? ALL)
  return {
    unit, month: params.get('month'), params, write,
    scope: useMemo(() => ({ year, provinceId, contractorId }), [year, provinceId, contractorId]),
  }
}

/** The filters as the sheet shows them. @returns {import('../../lists/Filters').Field[]} */
export function scopeFields({ params, unit, units, data, isContractor }) {
  const today = data ? String(data.today.year) : ''
  return [
    { key: 'unit', label: 'Count', value: unit, normal: units[0], options: units.map((value) => ({ value, label: UNIT_NAMES[value] })) },
    { key: 'year', label: 'Year', value: params.get('year') ?? today, normal: today, options: yearOptions(data?.today.year) },
    !isContractor && { key: 'contractor', label: 'Contractor', value: params.get('contractor') ?? ALL, options: named('All contractors', data?.contractors) },
    { key: 'province', label: 'Province', value: params.get('province') ?? ALL, options: named('All provinces', inEnglish(data?.provinces)) },
  ].filter(Boolean)
}

/** The address after a few choices; a month belongs to its year. */
export function withScope(params, changes, fields) {
  const normal = Object.fromEntries(fields.map((field) => [field.key, field.normal ?? ALL]))
  const next = Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, value === normal[key] ? null : value]))
  return changed(params, 'year' in changes ? { ...next, month: null } : next)
}
