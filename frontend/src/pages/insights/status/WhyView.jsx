import InsightsCard, { RoundButton } from '../../../components/insights-kit/InsightsCard'
import Glyph from '../../../components/insights-kit/Glyph'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import { STOPS, amount, reasonsOf, unitWord } from './model'

const STEPS = [
  { key: 1, name: 'Up to 3 months', short: 'Up to 3 mo', bands: ['lt_1m', 'm1_3'] },
  { key: 2, name: '3 to 6 months', short: '3 to 6', bands: ['m3_6'] },
  { key: 3, name: 'Over 6 months', short: 'Over 6', bands: ['gt_6m'] },
  { key: 0, name: 'No start date', bands: ['no_date'] },
]
const inBands = (line, bands) => Object.values(line.ages).reduce((sum, by) => sum + bands.reduce((n, band) => n + (by[band] ?? 0), 0), 0)
const OURS = 'PM / coordinator'
const SHORT = { [OURS]: 'PM or coordinator', 'ICT authority': 'ICT', 'CRA authority': 'CRA' }

/** Who must act on a line: the owner of most of its rows. */
function ownerOf(line, rows, unit) {
  const by = {}
  for (const row of rows) if (line.reasons.includes(row.label)) by[row.owner] = (by[row.owner] ?? 0) + row[unit]
  const names = Object.keys(by).sort((a, b) => by[b] - by[a])
  return names.length > 1 ? 'Several teams' : SHORT[names[0]] ?? names[0]
}

export default function WhyView({ columns, own, onOpen }) {
  return (
    <div className="st-stops is-new">
      {STOPS.map((stop) => <Stop key={stop.key} stop={stop} column={columns[stop.key]} own={own} onOpen={onOpen} />)}
    </div>
  )
}

function Stop({ stop, column, own, onOpen }) {
  const { unit } = stop
  const total = column.pending[unit], lines = reasonsOf(column, unit)
  const byPlace = own && stop.key === 'dt'
  const open = (name, more = []) => onOpen({ name, base: [{ key: 'col', value: stop.key }, ...more] })
  const reason = (list) => list.map((value) => ({ key: 'reason', value }))
  const groups = [
    [byPlace ? 'Your provinces' : 'Where it waits', 'wait', lines.filter((l) => l.state !== 'pr')],
    [stop.key === 'dt' ? 'Why problematic' : 'Why rejected', 'bad', lines.filter((l) => l.state === 'pr')],
  ].filter(([, , list]) => list.length)
  const old = lines.reduce((sum, line) => sum + inBands(line, ['gt_6m']), 0)
  const ours = column.rows.filter((row) => row.owner === OURS)
  const facts = [{ key: 'old', n: old, text: 'waited over 6 months', go: () => open(`${stop.short}: over 6 months`, [{ key: 'age', value: 'gt_6m' }]) }]
  if (stop.key !== 'dt') facts.push({ key: 'only', n: column.only, text: `need only ${stop.short}`, go: () => open(`Only ${stop.short} is missing`, [{ key: 'only', value: '1' }]) })
  else if (!own) facts.push({ key: 'ours', n: ours.reduce((n, r) => n + r[unit], 0), text: 'wait for PM or coordinator', go: () => open('Drive test: waits for PM or coordinator', reason(ours.map((r) => r.label))) })
  const most = Math.max(1, ...lines.map((l) => l.n))
  return (
    <InsightsCard area="stop" title={stop.title} sub={amount(total, unit)}
      tools={total > 0 && <RoundButton glyph="arrow" label={`See who holds the ${fmtCount(total)} ${unitWord(total, unit)}`} onClick={() => open(stop.title)} />}>
      {total === 0 ? <p className="st-none"><Glyph name="tick" size={28} /><b>Nothing is waiting here</b></p> : (
        <>
          <div className="sn-facts">
            {facts.map((f) => <button key={f.key} type="button" onClick={f.go}><b>{fmtCount(f.n)}</b><span>{f.text}</span></button>)}
          </div>
          <div className="sn-lines">
            {groups.map(([head, tone, list], i) => [
              <p key={head} className={`sn-head sn-${tone}`}><b>{head}</b>{STEPS.slice(0, 3).map((s) => <span key={s.key}><i className={`sn-${s.key}`} />{i ? null : s.short}</span>)}</p>,
              ...list.map((line) => (
                <Line key={line.key} line={line} tone={tone} most={most} unit={unit} who={byPlace ? null : own && ownerOf(line, column.rows, unit) === 'Contractor' ? 'You' : ownerOf(line, column.rows, unit)}
                  onOpen={() => open(`${stop.short}: ${line.name}`, reason(line.reasons))} />
              )),
            ])}
          </div>
        </>
      )}
    </InsightsCard>
  )
}

function Line({ line, tone, most, unit, who, onOpen }) {
  const tipOf = useTip()
  const parts = STEPS.map((step) => ({ ...step, n: inBands(line, step.bands) })).filter((p) => p.n > 0)
  const known = parts.reduce((n, p) => n + p.n, 0)
  const rows = [...parts.map((p) => ({ label: p.name, value: fmtCount(p.n) })), ...(line.tip?.rows ?? [])]
  const spoken = [`${line.name}: ${amount(line.n, unit)}`, who && `next step: ${who}`, ...parts.map((p) => `${p.name} ${fmtCount(p.n)}`)].filter(Boolean).join(', ')
  return (
    <button type="button" className={`sn-line sn-${tone}`} aria-label={`${spoken}. Show details`} onClick={onOpen} {...tipOf({ title: line.name, under: true, rows })}>
      <span><b>{line.name}</b>{who && <small>{who}</small>}</span>
      <u><s style={{ width: `${(line.n / most) * 100}%` }}>{(known ? parts : [{ key: 0, n: 1 }]).map((p) => <i key={p.key} className={`sn-${p.key}`} style={{ flexGrow: p.n }} />)}</s></u>
      <b>{fmtCount(line.n)}</b>
    </button>
  )
}
