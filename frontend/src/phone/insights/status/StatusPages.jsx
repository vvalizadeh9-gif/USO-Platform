import { fmtCount } from '../../../components/insights-kit/format'
import { GROUP_LABELS, STATES, STOPS, amount, groupedReasons, legendOf, rankingOf, reasonsOf, waitingOf, wordsOf } from '../../../pages/insights/status/model'
import { Pick, Words } from '../../kit/Controls'
import { CardHead, Legend, Lines } from '../../kit/Figures'
import Run from '../../kit/Run'
import { MARK_TONE, TONE } from '../../kit/tones'
import { Empty, Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'

const legendItems = (items) => items.map(({ mark, label }) => [label, MARK_TONE[mark]])

/** How long it has waited: a column for each age. */
function Bands({ bands }) {
  const sums = bands.map(({ parts }) => parts.reduce((sum, part) => sum + part.n, 0)), most = Math.max(1, ...sums)
  return (
    <ol className="pn-bands" aria-label="Waiting time">
      {bands.map((band, i) => (
        <li key={band.key}>
          <b>{fmtCount(sums[i])}</b>
          <i aria-hidden="true" style={{ height: `${(34 * sums[i]) / most}px` }}>{band.parts.map((part) => <s key={part.mark} style={{ flex: part.n, background: MARK_TONE[part.mark] }} />)}</i>
          <small>{band.short}</small>
        </li>
      ))}
    </ol>
  )
}

/** Lines under the heads they start with. */
function headed(lines) {
  const groups = []
  for (const line of lines) {
    if (line.head) groups.push({ head: line.head, lines: [] })
    groups.at(-1).lines.push(line)
  }
  return groups
}

/** Why one step is not done: where it waits, what went wrong, and for how long. */
export function StopPage({ stop, column, own, onOpen }) {
  const { unit, title, short } = stop, total = column.pending[unit], words = wordsOf(stop, own), lines = reasonsOf(column, unit)
  const base = [{ key: 'col', value: stop.key }], max = Math.max(1, ...lines.map(({ n }) => n))
  const rowOf = (line) => ({
    key: line.key, name: line.name, n: line.n, tone: MARK_TONE[line.mark],
    onPress: () => onOpen({ name: `${short}: ${line.name}`, base: [...base, ...line.reasons.map((value) => ({ key: 'reason', value }))] }),
  })
  if (!total) return <div className="pn-fit"><section className="pn-card pn-grow is-middle"><Empty title="Nothing is waiting here" /></section></div>
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-chart is-why">
        <CardHead title={title} note={amount(total, unit)} onOpen={() => onOpen({ name: title, base })} />
        {headed(groupedReasons(lines, words)).map((group) => <div key={group.head}><h3>{group.head}</h3><Lines label={group.head} max={max} rows={group.lines.map(rowOf)} /></div>)}
        <h3>Waiting time</h3>
        <Bands bands={waitingOf(lines, words)} />
        <Legend items={legendItems(legendOf(words, (state) => lines.some((line) => line.ages[state])))} />
      </section>
    </div>
  )
}

const GroupPick = ({ options, by, onBy }) => options.length > 1 && <Pick label="Group by" value={by} options={options} onChange={onBy} />

const STOP_WORDS = STOPS.map(({ key }) => ({ value: key, label: key.toUpperCase() }))
/** Who holds what is left at one step, the most first. */
export function HoldersPage({ scopeParams, options, by, onBy, stopKey, onStop, legend, onOpen }) {
  const read = useRead('/kpi/status/holders', { ...scopeParams, group_by: by }), stop = STOPS.find(({ key }) => key === stopKey) ?? STOPS[0]
  const rowOf = (row, group) => ({
    key: row.key, name: row.label, note: [row.meta?.coordinator, row.meta?.rm].filter(Boolean).join(', '), n: row[stop.key],
    parts: STATES.map(({ key, mark }) => ({ n: row.states[stop.key][key] ?? 0, tone: MARK_TONE[mark] })),
    onPress: () => onOpen({ name: `${row.label}: ${stop.key === 'dt' ? 'drive test not done' : stop.title}`, base: [{ key: 'col', value: stop.key }, { key: group, value: row.key }] }),
  })
  return (
    <Loaded read={read}>
      {({ rows, totals, group_by: group }) => (
        <div className="pn-fit">
          <div className="pn-tools"><GroupPick options={options} by={by} onBy={onBy} /><Words label="Step" options={STOP_WORDS} value={stop.key} onChange={onStop} /></div>
          <section className="pn-card pn-grow is-long">
            <Legend items={legendItems(legend)} />
            <Run label="Not done, in order"><Lines label={`Not done, by ${GROUP_LABELS[group].toLowerCase()}`} rows={[...rows].sort((a, b) => b[stop.key] - a[stop.key]).map((row) => rowOf(row, group))} /></Run>
            <p className="pn-sum"><span>Total {stop.unit}</span><b>{fmtCount(totals[stop.key])}</b></p>
          </section>
        </div>
      )}
    </Loaded>
  )
}

/** Everyone on one measure, against the country. A press shows only them. */
export function NationalPage({ scopeParams, own, options, by, onBy, measure, measures, onMeasure, onMember }) {
  const read = useRead('/kpi/status/national', { ...scopeParams, group_by: by })
  const rowOf = (group, goal) => (row) => ({
    key: row.key, name: row.name, note: [`${fmtCount(row.count)} of ${amount(row.of, row.unit)}`, !own && row.few && 'too few to compare'].filter(Boolean).join(', '),
    n: row.value, goal: goal ?? undefined, text: row.percent, isLate: row.missing > 0, more: row.missing ? `−${fmtCount(row.missing)}` : '',
    parts: [{ n: row.value, tone: row.few ? TONE.none : TONE.good }, { n: row.missing > 0 ? goal - row.value : 0, tone: TONE.badPale }],
    onPress: (row.named && onMember(group, row.key)) || undefined,
  })
  return (
    <Loaded read={read}>
      {(data) => {
        const { goal, top, rows } = rankingOf(data, measure)
        return (
          <div className="pn-fit">
            <div className="pn-tools"><Pick label="Measure" value={measure} options={measures} onChange={onMeasure} /><GroupPick options={options} by={by} onBy={onBy} /></div>
            <section className="pn-card pn-grow is-long">
              <Legend items={[...(goal == null ? [] : [[`National ${Math.round(goal)}%`, TONE.ink, 'is-tick']]), ['Done', TONE.good], ...(goal == null ? [] : [['Short of it', TONE.badPale]])]} />
              <Run label="Everyone, in order">{rows.length ? <Lines label="Ranking" max={top} rows={rows.map(rowOf(data.group_by, goal))} /> : <Empty title="Nothing to show here" />}</Run>
            </section>
          </div>
        )
      }}
    </Loaded>
  )
}
