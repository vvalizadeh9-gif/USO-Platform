import { useState } from 'react'
import BarTable, { BarCell } from '../../../components/insights-kit/BarTable'
import InsightsCard from '../../../components/insights-kit/InsightsCard'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { longest, sortRows } from '../../../components/insights-kit/tableSort'
import { LENS_LABELS, PERIODS, TOTALS, amount, byWork, isEmpty, isFriday, isPicked } from './model'

/** Below this many rows there is room for taller ones. */
const FEW = 8

/** Who did what: everyone of the grouping, also with nothing done. */
export default function ActivityTable({ data, own, view, onLens, onPick }) {
  const { lens, lenses, period, rows, totals } = data
  return (
    <InsightsCard area="who" title={own ? 'Your provinces' : 'Who did what'}
      beside={lenses.length > 1 && (
        <WordSwitch small label="Group by" options={lenses.map((value) => ({ value, label: LENS_LABELS[value] }))} value={lens} onChange={onLens} />
      )}
      tools={<span className="ik-quiet act-note">Only work done in UEP, no CPM imports</span>}>
      {isEmpty(totals) ? <NoActivity period={period} /> : <Rows key={lens} lens={lens} rows={rows} totals={totals} view={view} onPick={onPick} />}
    </InsightsCard>
  )
}

function Rows({ lens, rows, totals, view, onPick }) {
  const [sort, setSort] = useState({ key: 'dt', dir: -1 })
  const most = longest(rows, TOTALS)
  return (
    <BarTable className={rows.length < FEW ? 'is-roomy' : ''} label="Who did what, scrolls" nameTitle={LENS_LABELS[lens]}
      columns={TOTALS} totals={totals} sort={sort} onSort={setSort}>
      {sortRows(rows, sort, byWork).map((row) => <MemberRow key={row.key} row={row} lens={lens} most={most} view={view} onPick={onPick} />)}
    </BarTable>
  )
}

function MemberRow({ row, lens, most, view, onPick }) {
  const member = { lens, key: row.key }
  return (
    <tr>
      <th scope="row">
        <button type="button" className="act-name" aria-pressed={isPicked(view, null, member)} aria-label={`${row.label}. Filter the list`}
          onClick={() => onPick(null, member)}>{row.label}</button>
      </th>
      {TOTALS.map(({ key, name, unit, mark }) => (
        <BarCell key={key} value={row[key]} most={most[key]} parts={[{ mark, n: 1 }]} aria-pressed={isPicked(view, key, member)}
          aria-label={`${row.label}, ${name}: ${amount(row[key], unit)}. Filter the list`} onClick={() => onPick(key, member)} />
      ))}
    </tr>
  )
}

function NoActivity({ period }) {
  return (
    <div className="act-empty">
      <b>No activity {PERIODS.find(({ value }) => value === period.key).empty}</b>
      {period.key === 'day' && isFriday(period.from) && <span>Friday is the weekend.</span>}
    </div>
  )
}
