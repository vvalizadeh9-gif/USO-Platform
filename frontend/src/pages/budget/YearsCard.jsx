import { useState } from 'react'
import InsightsCard from '../../components/insights-kit/InsightsCard'
import { useTip } from '../../components/insights-kit/tip'
import { Bars, BudgetMap } from './charts'
import { INK, SEEN, STEPS, inT, keysOf, says } from './model'
import { Tick } from './parts'
import { pressable } from './pressable'

const DESIGNS = [{ name: 'Bars', Chart: Bars }, { name: 'Map', Chart: BudgetMap }]

/** The allocated budget, always shown, and the five amounts to compare with it, each with its amount in the chosen year. */
function Checks({ rows, steps, on, onTick, year }) {
  const now = rows.findIndex((r) => r.year === year)
  return (
    <div className="bu-checks" role="group" aria-label="Compare the allocated budget with">
      <label className="is-fixed" title="Always shown">
        <input type="checkbox" checked disabled />
        <Tick color={INK} />
        <span>Allocated budget<small><b>{inT(rows[now].budget)}</b> in {year}</small></span>
      </label>
      {STEPS.map((s) => (
        <label key={s.key}>
          <input type="checkbox" checked={on[s.key]} onChange={() => onTick(s.key)} />
          <Tick color={s.color} />
          <span>{s.name}<small><b>{inT(steps.years[s.key][now])}</b> in {year}</small></span>
        </label>
      ))}
    </div>
  )
}

/** The years against their budget, as bars or as a map of the money. The ticks
 * and the chosen year stay when the design changes. */
export default function YearsCard({ rows, steps, years, allocated, on, onTick, year, onYear }) {
  const tip = useTip()
  const [design, setDesign] = useState(0)
  const shown = STEPS.filter((s) => on[s.key])
  const tipOf = (i) => {
    const r = rows[i]
    return tip({ title: String(r.year), rows: [
      { label: 'Allocated budget', value: inT(r.budget) },
      ...shown.flatMap((s) => {
        const extra = steps.extra[s.key][i]
        return [{ label: s.name, value: inT(steps.years[s.key][i]) }, ...(extra >= SEEN ? [{ label: 'of it extra cost', value: inT(extra) }] : [])]
      }),
      ...(on.air && r.next >= SEEN ? [{ label: 'Moves to next year', value: inT(r.next) }] : []),
      ...(on.air && r.sent_back >= SEEN ? [{ label: 'Back to previous year', value: inT(r.sent_back) }] : []),
    ] })
  }
  const press = (i) => pressable(years[i] === year, `${years[i]}, allocated budget ${inT(rows[i].budget)} trillion rial`, () => onYear(years[i]))
  const { name, Chart } = DESIGNS[design]
  const view = { rows, steps, years, allocated, shown, at: years.indexOf(year), tipOf, press }
  return (
    <InsightsCard area="years" title="Budget year by year" sub={<span className="bu-says">{says(view)}</span>}
      tools={<div className="bu-pick" role="group" aria-label="Design">{DESIGNS.map((d, i) => <button key={d.name} type="button" aria-pressed={i === design} onClick={() => setDesign(i)}>{d.name}</button>)}</div>}>
      <Checks rows={rows} steps={steps} on={on} onTick={onTick} year={year} />
      <div className="bu-stage" key={name}><Chart {...view} /></div>
      <p className="bu-foot">
        {keysOf(view).map(([look, label, color]) => (
          <span key={label}>{look === 'plus' ? <em>+</em> : <i className={`bu-key is-${look}`} style={color && { '--k': color }} />}{label}</span>
        ))}
      </p>
    </InsightsCard>
  )
}
