// The filters of the site list, on the computer and on the phone.
import { useEffect, useState } from 'react'
import api from '../../api/client'
import { provinceName } from '../../lib/provinceNames'
import { SHAMSI_MONTHS_EN } from '../../lib/shamsi'
import { UNATTRIBUTED } from './constants'
import { ageName, filtersFor } from './siteListModel'

const NONE = []

/** The names behind the ids. A contractor is never given the other companies. */
export function useNames(isContractor) {
  const [names, setNames] = useState({ provinces: NONE, categories: NONE, contractors: NONE })
  useEffect(() => {
    const read = (key, path) => api.get(path).then((r) => setNames((old) => ({ ...old, [key]: r.data }))).catch(() => {})
    read('provinces', '/reference/provinces')
    read('categories', '/reference/problem-categories')
    if (!isContractor) read('contractors', '/reference/contractors')
  }, [isContractor])
  return names
}

/** The filters as [name, label, "all" word, options], in the order they are shown. */
export function selectsOf({ bucket, isContractor, names, data }) {
  const keyed = (list) => (list ?? NONE).map(({ key, label }) => ({ value: key, label }))
  const own = filtersFor(bucket)
  return [
    ['province_id', 'Province', 'All provinces', names.provinces.map((p) => ({ value: String(p.id), label: provinceName(p.name) })).sort((a, b) => a.label.localeCompare(b.label))],
    !isContractor && ['contractor_id', 'Contractor', 'All contractors', [{ value: UNATTRIBUTED, label: 'No contractor' }, ...names.contractors.map((c) => ({ value: String(c.id), label: c.name }))]],
    ['category', 'Category', 'All categories', [...names.categories.map((c) => c.name), 'Uncategorized'].map((name) => ({ value: name, label: name }))],
    ['age_band', ageName(bucket), 'All times', keyed(data?.age_bands)],
    ['stage', 'Stage', 'All stages', keyed(data?.ongoing_stages)],
  ].filter((select) => select && own.includes(select[0]))
}

/** What a link brought that no field shows: a month, a fix owner. */
export function chipsOf({ year, month, owner_role_id: owner }) {
  return [
    month && year && { names: ['month', 'year'], label: `${SHAMSI_MONTHS_EN[month - 1]} ${year}` },
    owner && { names: ['owner_role_id'], label: 'One fix owner' },
  ].filter(Boolean)
}
