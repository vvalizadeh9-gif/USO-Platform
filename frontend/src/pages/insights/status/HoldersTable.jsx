import { useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import { useFetch } from '../../drivetest/dashboard/hooks'
import { GROUP_LABELS, STATES, STOPS, amount, nextSort, sortRows, wordsOf } from './model'

const COLUMNS = STOPS.length + 1

/** The table: the titles and the Total stay in view, only the rows scroll. */
export default function HoldersTable({ data, own, scopeParams, canUnfold, sort, onSort, onOpen }) {
  const { rows, totals, group_by: by } = data
  const most = Object.fromEntries(STOPS.map(({ key }) => [key, Math.max(1, ...rows.map((row) => row[key]))]))
  const shared = { own, most, onOpen }
  const holder = (key, value) => ({ key, value })
  return (
    <div className="st-table" tabIndex={0} role="group" aria-label="What is left, by holder">
      <table>
        <thead>
          <tr>
            <SortHead name={GROUP_LABELS[by]} column="name" sort={sort} onSort={onSort} />
            {STOPS.map((stop) => <SortHead key={stop.key} name={stop.short} unit={stop.unit} column={stop.key} sort={sort} onSort={onSort} />)}
          </tr>
        </thead>
        <tbody>
          {sortRows(rows, sort).map((row) => (canUnfold
            ? <ProvinceRows key={row.key} row={row} scopeParams={scopeParams} sort={sort} {...shared} />
            : <HolderRow key={row.key} row={row} holders={[holder(by, row.key)]} name={row.label} title={<b className="st-plain">{row.label}</b>} {...shared} />))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row"><b className="st-plain">Total</b></th>
            {STOPS.map(({ key }) => <td key={key}><span className="st-hold"><s /><b>{fmtCount(totals[key])}</b></span></td>)}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function SortHead({ name, unit, column, sort, onSort }) {
  const on = sort.key === column
  const way = on && (sort.dir < 0 ? 'descending' : 'ascending')
  return (
    <th scope="col" aria-sort={way || 'none'}>
      <button type="button" onClick={() => onSort(nextSort(sort, column))}>
        {name}{unit && <small>{unit}</small>}
        <span className={`st-way${way ? ` is-${way}` : ''}`}><Glyph name="chevron" size={16} /></span>
      </button>
    </th>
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
        <td key={stop.key}>
          <HeldCell stop={stop} n={row[stop.key]} states={row.states[stop.key]} name={name} most={most[stop.key]} own={own}
            onOpen={() => onOpen({ name: `${name}: ${stop.key === 'dt' ? 'drive test not done' : stop.title}`, base: [{ key: 'col', value: stop.key }, ...holders] })} />
        </td>
      ))}
    </tr>
  )
}

/** One bar, as long as its share of the largest, split by state. */
function HeldCell({ stop, n, states, name, most, own, onOpen }) {
  const tipOf = useTip()
  if (!n) return <span className="st-hold is-nil"><s /><b>0</b></span>
  const words = wordsOf(stop, own)
  const parts = STATES.filter(({ key }) => states[key] > 0)
  const tip = { title: name, under: true, rows: parts.map(({ key, mark }) => ({ label: words[key], value: fmtCount(states[key]), mark })) }
  return (
    <button type="button" className="st-hold" aria-label={`${name}, ${stop.title}: ${amount(n, stop.unit)}. Show details`} onClick={onOpen} {...tipOf(tip)}>
      <s>
        <u style={{ width: `${(n / most) * 100}%` }}>
          {parts.map(({ key, mark }) => <i key={key} className={`is-${mark}`} style={{ flexGrow: states[key] }} />)}
        </u>
      </s>
      <b>{fmtCount(n)}</b>
    </button>
  )
}
