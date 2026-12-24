// The pages that Drive test and Acceptance share: work comes in, is done, and
// the rest waits. Every number comes from the model of the computer's page.
import { UNIT_NAMES } from '../../../components/insights-kit/scopeOptions'
import { fmtCount } from '../../../components/insights-kit/format'
import { stepScale } from '../../../components/insights-kit/chartMath'
import { Stepper, Words } from '../../kit/Controls'
import { CardHead, Legend, Lines, Press, Totals } from '../../kit/Figures'
import { MARK_TONE, TONE } from '../../kit/tones'
import { Empty } from '../../shell/States'

const VIEWS = (allYears) => [{ value: 'month', label: allYears ? 'Each year' : 'Each month' }, { value: 'gap', label: 'Gap so far' }]
const toneOf = (mark) => (mark === 'notFiled' ? 'none' : mark)

/** A card of the computer's totals (TotalCard) as a row. */
export const totalRow = ({ key, tone, icon, name, value, unit, second, percent, label, line, quiet }, onOpen, isPart = false) => ({
  key, status: icon, tone: toneOf(tone), line: MARK_TONE[tone], name, text: fmtCount(value), unit, isPart, spoken: label,
  note: quiet || percent == null ? second : `${second}, ${percent}%`, share: line === false ? 0 : (percent ?? 100) / 100, onPress: () => onOpen(key),
})

/** @param {{ totals: { lead: object[], whole: object, parts: object[] }, onOpen: (key: string) => void, note?: string }} props */
export function TotalsPage({ totals: { lead, whole, parts }, onOpen, note }) {
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow">
        {note && <p className="pn-hint">{note}</p>}
        <Totals rows={[...[...lead, whole].map((card) => totalRow(card, onOpen)), ...parts.map((card) => totalRow(card, onOpen, true))]} />
      </section>
    </div>
  )
}

/** Done against the plan, what came in as the thin line under it. */
function eachRow(month, onPick) {
  const { done, plan, gap, future, first } = month, missed = gap < 0 ? -gap : 0
  return {
    key: month.key, name: month.short, n: done, goal: plan ?? undefined, thin: future ? 0 : first, of: Math.max(plan ?? 0, done + missed, first),
    parts: future ? [] : [{ n: done, tone: TONE.good }, { n: missed, tone: TONE.badPale }], text: future ? '–' : undefined,
    more: gap ? `${gap > 0 ? '+' : '−'}${fmtCount(Math.abs(gap))}` : '', isMoreBad: gap < 0, onPress: onPick,
  }
}
const gapRow = (month, onPick) => ({
  key: month.key, name: month.short, n: month.end, of: month.totalDone + month.end, isLate: true, onPress: onPick,
  parts: [{ n: month.totalDone, tone: TONE.good }, { n: month.end, tone: TONE.badPale }],
})

/**
 * The months of a year, or every year.
 * @param {{ model: object, allYears: boolean, canSeeGap: boolean, view: string, onView: (view: string) => void, words: { came: string, done: string },
 *   factsOf: (month: object, gapView: boolean) => object[], onPick: (i: number) => void, note?: string }} props
 */
export function MonthsPage({ model, allYears, canSeeGap, view, onView, words, factsOf, onPick, note }) {
  const isGap = canSeeGap && view === 'gap', { months, planned } = model
  const rows = months.map((month, i) => {
    const row = (isGap ? gapRow : eachRow)(month, () => onPick(i))
    const facts = factsOf(month, isGap).map(({ label, value }) => (value == null ? label : `${label} ${value}`))
    return { ...row, spoken: `${month.label}. ${facts.join(', ')}` }
  }).filter((_, i) => !(isGap && months[i].future))
  const legend = isGap ? [[words.done, TONE.good], ['Gap since the start', TONE.badPale]]
    : [[words.done, TONE.good], ...(planned ? [['Missed', TONE.badPale]] : []), [words.came, TONE.airPale, 'is-thin'], ...(planned ? [['Plan', TONE.ink, 'is-tick']] : [])]
  return (
    <div className="pn-fit">
      {canSeeGap && <div className="pn-tools"><Words label="Chart" value={isGap ? 'gap' : 'month'} options={VIEWS(allYears)} onChange={onView} /></div>}
      {note && !isGap && <p className="pn-notice">{note}</p>}
      <section className="pn-card pn-grow is-chart"><Legend items={legend} /><Lines isShort label={allYears ? 'Year by year' : 'Month by month'} rows={rows} /></section>
    </div>
  )
}

const STEP_TONE = { start: TONE.start, in: TONE.air, out: TONE.good, moved: TONE.none, now: TONE.ink }

/** What we had, what came in, what went out, what is left. */
function Steps({ steps }) {
  const { cut, y } = stepScale(steps)
  return (
    <div className="pn-flow">
      {steps.map(({ key, tone, name, from, to, text, onOpen, title }) => (
        <Press key={key} onPress={onOpen} title={title} className={cut && !from && to > 0 ? 'is-cut' : undefined}
          style={{ '--from': `${y(from)}%`, '--to': `${y(to)}%`, '--tone': STEP_TONE[tone] }}>
          <span><b>{text}</b><i aria-hidden="true" /></span><small>{name}</small>
        </Press>
      ))}
    </div>
  )
}

/** The figures of a month that its steps do not show: the plan, then the gap. */
const MARKS_IN_STEPS = new Set(['tested', 'accepted', 'basket']), NAMES_IN_STEPS = /^(New|Moved|Pending)/
function factsBeside(month, factsOf, canSeeGap) {
  if (month.all || month.future) return []
  const rest = factsOf(month, false).filter(({ mark, label }) => !MARKS_IN_STEPS.has(mark) && !NAMES_IN_STEPS.test(label))
  return canSeeGap ? [...rest, ...factsOf(month, true)] : rest
}
function Facts({ facts }) {
  if (!facts.length) return null
  return (
    <section className="pn-card">
      <dl className="pn-facts4">
        {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt>{value != null && <dd>{value}</dd>}</div>)}
      </dl>
    </section>
  )
}

/**
 * One month, or all years together.
 * @param {{ month: object, steps: object[], sub: string, planned: string, factsOf: (month: object, gapView: boolean) => object[],
 *   canSeeGap: boolean, onStep: (by: number) => void, canPrev: boolean, canNext: boolean }} props
 */
export function MonthPage({ month, steps, sub, planned, factsOf, canSeeGap, onStep, canPrev, canNext }) {
  return (
    <div className="pn-fit">
      {month.all ? <h2 className="pn-group">{month.label}</h2>
        : <Stepper label={month.label} names={['Previous month', 'Next month']} onBack={canPrev ? () => onStep(-1) : undefined} onNext={canNext ? () => onStep(1) : undefined} />}
      {month.future
        ? <section className="pn-card pn-grow is-middle"><Empty title={month.plan ? `${fmtCount(month.plan)} ${planned} planned` : 'Not started'}>This month has not started yet.</Empty></section>
        : <section className="pn-card pn-grow is-chart"><CardHead title={sub} /><Steps steps={steps} /></section>}
      <Facts facts={factsBeside(month, factsOf, canSeeGap)} />
    </div>
  )
}

/** How long the rest has waited; the arrow opens all of it. */
export function WaitingPage({ waiting: { bands, total }, legend, unit, word, isNow, onOpen }) {
  const rows = bands.map(({ key, name, parts }) => ({ key, name, n: parts.reduce((sum, part) => sum + part.n, 0), parts: parts.map((part) => ({ n: part.n, tone: MARK_TONE[part.mark] })) }))
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-chart">
        <CardHead title={isNow ? 'Waiting time, now' : 'Waiting time'} note={`${fmtCount(total)} ${UNIT_NAMES[unit].toLowerCase()} ${word}`} onOpen={onOpen} />
        <Legend items={legend.map(({ mark, label }) => [label, MARK_TONE[mark]])} />
        <Lines rows={rows} label="Waiting time" />
      </section>
    </div>
  )
}

/** Why, or where: largest first. A line opens what is behind it. */
export function CausesPage({ title, lines, empty, isNow, onOpen, onLine }) {
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-chart">
        <CardHead title={isNow ? `${title}, now` : title} onOpen={onOpen} />
        {lines.length ? <Lines label={title} rows={lines.map((line) => ({ key: line.key, name: line.name, n: line.n, tone: MARK_TONE[line.mark], onPress: () => onLine(line) }))} />
          : <Empty title={empty} />}
      </section>
    </div>
  )
}
