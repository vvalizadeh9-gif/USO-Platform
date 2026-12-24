import { useMemo } from 'react'
import { SEEN, STEPS, inT, says, stepOf, sumOf, totalsOf } from '../../../pages/budget/model'
import { Pick } from '../../kit/Controls'
import { CardHead, Legend, Lines, Totals } from '../../kit/Figures'
import { MARK_TONE, TONE } from '../../kit/tones'

/** Allocated, used and accepted with its two parts. */
export function TotalsPage({ model, onOpen }) {
  const { lead, whole, parts } = totalsOf(model)
  const row = (isPart) => ({ key, tone, icon, name, value, second, share }) => ({
    key, status: icon, tone, line: MARK_TONE[tone], name, text: inT(value), unit: 'T', note: second, share: share / 100, isPart, spoken: `${name}, ${inT(value)} trillion rial, ${second}`, onPress: onOpen,
  })
  return (
    <div className="pn-fit"><section className="pn-card pn-grow">
      <Totals rows={[...[...lead, whole].map(row(false)), ...parts.map(row(true))]} />
      <p className="pn-hint">Trillion rial (T), all years</p>
    </section></div>
  )
}

const OPTIONS = STEPS.map(({ key, name }) => ({ value: key, label: `Allocated and ${name.toLowerCase()}` }))
/** One amount against the allocated budget, year by year. */
export function YearsPage({ model, step: asked, onStep, onOpen }) {
  const { rows, steps, years, allocated } = model, step = stepOf(asked) ?? stepOf('ok'), amounts = steps.years[step.key]
  const lines = rows.map((row, i) => {
    const amount = amounts[i], gap = row.budget - amount, extra = steps.extra[step.key][i]
    return {
      key: row.year, name: row.year, n: amount, goal: row.budget, of: Math.max(row.budget, amount), text: inT(amount), more: Math.abs(gap) >= SEEN ? `${gap > 0 ? '−' : '+'}${inT(Math.abs(gap))}` : '', isMoreBad: gap > 0,
      parts: [{ n: amount - extra, tone: step.color }, { n: extra, tone: TONE.yellow }, { n: Math.max(0, gap), tone: TONE.badPale }], onPress: () => onOpen(row.year),
      spoken: `${row.year}, allocated ${inT(row.budget)}, ${step.name} ${inT(amount)}, of it extra cost ${inT(extra)} trillion rial`,
    }
  })
  return (
    <div className="pn-fit">
      <div className="pn-tools"><Pick label="Compare" value={step.key} options={OPTIONS} onChange={onStep} /></div>
      <section className="pn-card pn-grow is-chart">
        <Legend items={[['Allocated', TONE.ink, 'is-tick'], [step.short, step.color], ['Extra cost', TONE.yellow], ['Gap', TONE.badPale]]} />
        <Lines isShort label="Budget year by year" rows={lines} />
        <p className="pn-sum"><span>All years</span><b>{inT(steps.total[step.key])}</b><em>of {inT(allocated)} T</em></p>
        <p className="pn-hint">{says({ rows, steps, years, allocated, shown: [step] })}</p>
      </section>
    </div>
  )
}

/** What fills the budget of each year, and what did not fit and moved. */
export function MovesPage({ model: { rows }, onOpen }) {
  const lines = useMemo(() => rows.map((row) => {
    const out = row.next + row.sent_back
    return {
      key: row.year, name: row.year, n: row.used, goal: row.budget, of: Math.max(row.budget, row.used + out), text: inT(row.used), more: out >= SEEN ? `+${inT(out)}` : '',
      parts: [{ n: row.own - row.came_used, tone: TONE.air }, { n: row.came_used, tone: TONE.wait }, { n: row.took_back, tone: TONE.airPale }, { n: out, tone: TONE.open }],
      spoken: `${row.year}, allocated ${inT(row.budget)}, used ${inT(row.used)}, moved out ${inT(out)}, moved in ${inT(row.came_in + row.took_back)} trillion rial`,
    }
  }), [rows])
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-chart">
        <CardHead title={`${inT(sumOf(rows, 'next'))} T moved to the next year`} note={`${inT(sumOf(rows, 'sent_back'))} T went back a year`} />
        <Legend items={[['Own sites', TONE.air], ['Year before', TONE.wait], ['Year after', TONE.airPale], ['Did not fit', '', 'is-open'], ['Allocated', TONE.ink, 'is-tick']]} />
        <Lines isShort label="Moves year by year" rows={lines.map((line) => ({ ...line, onPress: () => onOpen(line.key) }))} />
      </section>
    </div>
  )
}
