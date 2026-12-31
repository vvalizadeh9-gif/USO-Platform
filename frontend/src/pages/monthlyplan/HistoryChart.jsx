import { useState } from 'react'
import MonthPlot, { Box } from '../../components/insights-kit/MonthPlot'
import { PlanLine } from '../../components/insights-kit/TrendCharts'
import { scaleOf } from '../../components/insights-kit/chartMath'
import { fmtCount, fmtSigned } from '../../components/insights-kit/format'
import { monthEn } from './period'

const dash = (n, format = fmtCount) => (n == null ? '–' : format(n))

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

/** The pressed month in one line, and the closed months together. Every month is in the export. */
function MonthLine({ data, hasBase, focus }) {
  const row = data.rows[focus]
  const { total } = data
  const facts = factsOf(row, hasBase)
  return (
    <dl className="pl-month" aria-live="polite">
      <div className="is-name"><dt>{row.running ? 'This month' : 'Month'}</dt><dd>{monthEn(row.month)}</dd></div>
      {facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd className={f.mark === 'missed' ? 'is-bad' : undefined}>{f.value}</dd></div>)}
      {!row.future && row.pct != null && <div><dt>Of plan</dt><dd>{row.pct}%</dd></div>}
      {total.pct != null && <div className="is-sum"><dt>All closed months</dt><dd>{fmtCount(total.actual)} of {fmtCount(total.pip)}, {total.pct}%</dd></div>}
    </dl>
  )
}

/** One contractor's year (contractorYear), as a chart over the pressed month. */
export default function HistoryChart({ data, hasBase }) {
  const [focus, setFocus] = useState(() => Math.max(0, data.rows.findLastIndex((r) => !r.future)))
  return (
    <div className="pl-history">
      <div className="pl-history-plot"><YearPlot rows={data.rows} focus={focus} onPick={setFocus} hasBase={hasBase} /></div>
      <MonthLine data={data} hasBase={hasBase} focus={focus} />
    </div>
  )
}
