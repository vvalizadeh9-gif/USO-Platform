import { useCallback, useMemo, useState } from 'react'
import { pressSort, sortedBy } from '../../components/work-kit/listSort'
import { matchesFind } from './words'
import { provinceName } from '../../lib/provinceNames'

const ALL = ''
const NO_SELECTS = []

/** The names a column holds, A to Z, for its filter. */
const namesOf = (rows, of) => [...new Set(rows.map(of).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'fa'))

/**
 * The rows of one list as the title row and the headers ask for them: find,
 * filters, "N late" and the sort (UEP-83).
 *
 * @template Row
 * @param {Row[]} rows
 * @param {{ selects?: { key: string, label: string, all: string, of: (row: Row) => string, name?: (value: string) => string }[],
 *   isLate?: (row: Row) => boolean, values: Record<string, (row: Row) => string | number>, desc?: string[],
 *   sort: { key: string, dir: 1 | -1 }, find?: string, late?: boolean, picked?: Record<string, string> }} options
 *   find, late and picked: how it opens, from the address.
 */
export function useListView(rows, { selects = NO_SELECTS, isLate, values, desc, sort: first, find: firstFind = '', late: firstLate = false, picked: firstPicked = {} }) {
  const [find, setFind] = useState(firstFind)
  const [picked, setPicked] = useState(firstPicked)
  const [late, setLate] = useState(firstLate)
  const [sort, setSort] = useState(first)

  const found = useMemo(
    () => rows.filter((row) => matchesFind(row, find) && selects.every(({ key, of }) => !picked[key] || of(row) === picked[key])),
    [rows, find, selects, picked],
  )
  const lateRows = useMemo(() => (isLate ? found.filter(isLate) : []), [found, isLate])
  const shown = useMemo(() => sortedBy(late ? lateRows : found, sort, values), [late, lateRows, found, sort, values])
  const onSort = useCallback((key) => setSort((old) => pressSort(old, key, desc)), [desc])

  const filters = {
    find,
    onFind: setFind,
    selects: selects.map(({ key, label, all, of, name }) => ({
      key, label, value: picked[key] ?? ALL,
      options: [{ value: ALL, label: all }, ...namesOf(rows, of).map((value) => ({ value, label: name ? name(value) : value }))],
      onChange: (value) => setPicked((old) => ({ ...old, [key]: value })),
    })),
    changed: Boolean(find || late || Object.values(picked).some(Boolean)),
    onClear: () => { setFind(''); setPicked({}); setLate(false) },
  }
  return { shown, filters, sort, onSort, late, lateCount: lateRows.length, toggleLate: () => setLate((on) => !on) }
}

export const BY_PROVINCE = { key: 'province', label: 'Province', all: 'All provinces', of: (row) => row.province, name: provinceName }
