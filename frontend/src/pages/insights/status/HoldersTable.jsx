import { useState } from 'react'
import BarTable, { BarCell } from '../../../components/insights-kit/BarTable'
import Glyph from '../../../components/insights-kit/Glyph'
import { fmtCount } from '../../../components/insights-kit/format'
import { longest, sortRows } from '../../../components/insights-kit/tableSort'
import { useTip } from '../../../components/insights-kit/tip'
import { useFetch } from '../../drivetest/dashboard/hooks'
import { GROUP_LABELS, STATES, STOPS, amount, wordsOf } from './model'

const COLUMNS = STOPS.length + 1

/** Who holds what is left, one row each. */
export default function HoldersTable({ data, own, scopeParams, canUnfold, sort, onSort, onOpen }) {
  const { rows, totals, group_by: by } = data
  const shared = { own, most: longest(rows, STOPS), onOpen }
  const holder = (key, value) => ({ key, value })
  return (
    <BarTable label="What is left, by holder" nameTitle={GROUP_LABELS[by]} totals={totals} sort={sort} onSort={onSort}
      columns={STOPS.map(({ key, short, unit }) => ({ key, name: short, unit }))}>
      {sortRows(rows, sort).map((row) => (canUnfold
        ? <ProvinceRows key={row.key} row={row} scopeParams={scopeParams} sort={sort} {...shared} />
        : <HolderRow key={row.key} row={row} holders={[holder(by, row.key)]} name={row.label} title={<b className="ik-table-name">{row.label}</b>} {...shared} />))}
    </BarTable>
  )
}

/** A province, and the contractors in it once it is opened. */
function ProvinceRows({ row, scopeParams, sort, ...shared }) {
  const [open, setOpen] = useState(false)
  const people = [row.meta?.coordinator, row.meta?.rm].filter(Boolean).join(' · ')
  const province = { key: 'province', value: row.key }
  const title = (
    <button type="button" className="st-open" aria-expanded={open} title={people || undefined} onClick={() => setOpen(!open)}>
      <Glyph name="chevron" size={16} /><b>{row.label}</b><small>{people}</small>
    </button>
  )
  return (
    <>
      <HolderRow row={row} holders={[province]} name={row.label} title={title} {...shared} />
      {open && <Contractors province={row} scopeParams={scopeParams} sort={sort} {...shared} />}
    </>
  )
}

function Contractors({ province, scopeParams, sort, ...shared }) {
  const { data, error, reload } = useFetch('/kpi/status/holders', { ...scopeParams, group_by: 'province', expand: province.key })
  if (!data) {
    return (
      <tr className="is-sub">
        <td colSpan={COLUMNS}>
          {error ? <button type="button" className="st-again" onClick={reload}>The contractors did not load. Try again</button> : <span role="status">Loading…</span>}
        </td>
      </tr>
    )
  }
  return sortRows(data.rows, sort).map((row) => (
    <HolderRow key={row.key} sub row={row} name={`${province.label}, ${row.label}`} title={<span>{row.label}</span>}
      holders={[{ key: 'province', value: province.key }, { key: 'contractor', value: row.key }]} {...shared} />
  ))
}

function HolderRow({ row, name, title, holders, own, most, onOpen, sub = false }) {
  return (
    <tr className={sub ? 'is-sub' : undefined}>
      <th scope="row">{title}</th>
      {STOPS.map((stop) => (
        <HeldCell key={stop.key} stop={stop} n={row[stop.key]} states={row.states[stop.key]} name={name} most={most[stop.key]} own={own}
          onOpen={() => onOpen({ name: `${name}: ${stop.key === 'dt' ? 'drive test not done' : stop.title}`, base: [{ key: 'col', value: stop.key }, ...holders] })} />
      ))}
    </tr>
  )
}

/** One bar, split by state. */
function HeldCell({ stop, n, states, name, most, own, onOpen }) {
  const tipOf = useTip()
  const words = wordsOf(stop, own)
  const parts = STATES.filter(({ key }) => states[key] > 0)
  const tip = { title: name, under: true, rows: parts.map(({ key, mark }) => ({ label: words[key], value: fmtCount(states[key]), mark })) }
  return (
    <BarCell value={n} most={most} parts={parts.map(({ key, mark }) => ({ mark, n: states[key] }))}
      aria-label={`${name}, ${stop.title}: ${amount(n, stop.unit)}. Show details`} onClick={onOpen} {...tipOf(tip)} />
  )
}
