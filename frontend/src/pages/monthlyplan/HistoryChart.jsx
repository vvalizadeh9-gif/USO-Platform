import { useState } from 'react'
import MonthPlot, { Box } from '../../components/insights-kit/MonthPlot'
import { PlanLine } from '../../components/insights-kit/TrendCharts'
import { scaleOf } from '../../components/insights-kit/chartMath'
import { fmtCount, fmtSigned } from '../../components/insights-kit/format'
import { BEHIND_PERCENT } from './history'
import { monthEn } from './period'

const dash = (n, format = fmtCount) => (n == null ? '–' : format(n))
const percent = (n) => dash(n, (v) => `${v}%`)

function factsOf(row, hasBase) {
  return [
    ...(hasBase ? [{ label: 'Assigned', value: dash(row.assigned), mark: 'basket' }] : []),
    { label: 'Plan', value: dash(row.pip), mark: 'plan' },
    ...(row.future ? [] : [{ label: 'Delivered', value: dash(row.actual), mark: 'accepted' }]),
    ...(row.gap < 0 ? [{ label: 'Missed', value: fmtCount(-row.gap), mark: 'missed' }] : []),
  ]
}

/** Twelve months: delivered fills the column up to the plan line, and what is
 * missing under the line is red. The running month is not judged. */
export function YearPlot({ rows, focus, onPick, hasBase, short = (row) => monthEn(row.month).slice(0, 3) }) {
  const months = rows.map((row) => ({ plan: row.pip, future: row.future }))
  const y = scaleOf(rows.flatMap((row) => [row.pip ?? 0, row.actual ?? 0, hasBase ? row.assigned ?? 0 : 0]))
  const columns = rows.map((row) => {
    const facts = factsOf(row, hasBase)
    const label = `${monthEn(row.month)}${row.running ? ', running' : ''}`
    return {
      key: `${row.year ?? ''}${row.month}`, short: short(row), future: row.future, tip: { title: label, rows: facts },
      label: `${label}: ${facts.map((f) => `${f.label} ${f.value}`).join(', ')}`,
      marks: !row.future && (
        <>
          <span className="ik-tower">
            {hasBase && row.assigned > 0 && <Box mark="basket" height={y(row.assigned)} />}
            {row.gap < 0 && <Box mark="missed" bottom={y(row.actual)} height={y(row.pip) - y(row.actual)} />}
            {row.actual > 0 && <Box mark="accepted" height={y(row.actual)} />}
          </span>
          {row.gap < 0 && <b style={{ bottom: `${y(Math.max(row.pip, hasBase ? row.assigned ?? 0 : 0))}%` }}>{fmtSigned(row.gap)}</b>}
        </>
      ),
    }
  })
  return <MonthPlot kind="blocks" columns={columns} focus={focus} onPick={onPick}><PlanLine months={months} y={y} /></MonthPlot>
}

/** The same months as a table, each under its column of the chart. */
function YearTable({ data, hasBase, focus }) {
  const { rows, total } = data
  const low = (pct) => pct != null && pct < BEHIND_PERCENT
  const lines = [
    hasBase && ['Assigned', (r) => dash(r.assigned), ''],
    ['Plan', (r) => dash(r.pip), dash(total.pip)],
    ['Delivered', (r) => dash(r.actual), dash(total.pip == null ? null : total.actual)],
    ['Difference', (r) => dash(r.gap, fmtSigned), dash(total.gap, fmtSigned), (r) => r.gap < 0],
    ['Of plan', (r) => percent(r.pct), percent(total.pct), (r) => low(r.pct)],
  ].filter(Boolean)
  return (
    <table className="pl-year">
      <colgroup><col className="is-name" /><col span={rows.length} /><col className="is-sum" /></colgroup>
      <thead className="sr-only">
        <tr><th scope="col">Figure</th>{rows.map((r) => <th key={r.month} scope="col">{monthEn(r.month)}</th>)}<th scope="col">Closed months</th></tr>
      </thead>
      <tbody>
        {lines.map(([name, cell, sum, isBad]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {rows.map((r, i) => <td key={r.month} className={`${i === focus ? 'is-at' : ''}${isBad?.(r) ? ' is-bad' : ''}`.trim() || undefined}>{cell(r)}</td>)}
            <td className={isBad?.(total) ? 'is-bad' : undefined}>{sum && <b>{sum}</b>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** One contractor's year (contractorYear), as a chart over its own table. */
export default function HistoryChart({ data, hasBase }) {
  const [focus, setFocus] = useState(() => Math.max(0, data.rows.findLastIndex((r) => !r.future)))
  return (
    <div className="pl-history">
      <div className="pl-history-plot"><YearPlot rows={data.rows} focus={focus} onPick={setFocus} hasBase={hasBase} /><p aria-hidden="true">Closed</p></div>
      <YearTable data={data} hasBase={hasBase} focus={focus} />
    </div>
  )
}
