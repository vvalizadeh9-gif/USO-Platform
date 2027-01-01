import { fmtCount } from '../../../components/insights-kit/format'
import { STEPS, lateRows, monthRows, nameOf, progressRows } from './model'

const NAME = { dt: 'drive test', ict: 'ICT approval', cra: 'CRA approval' }
const words = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0])

/** The one sentence over the four boxes: who needs attention first. */
export default function ContractorAnswer({ data, view, chosen }) {
  return <p className="ik-card cx-say">{(view === 'late' ? late : view === 'monthly' ? monthly : progress)(data, chosen)}</p>
}

function progress(data, chosen) {
  if (chosen != null) {
    const parts = STEPS.map((s) => [s, progressRows(data, s.key).find((r) => r.id === chosen)]).filter(([, r]) => r?.share != null)
    return <><b>{nameOf(data, chosen)}</b>: {words(parts.map(([s, r]) => `${s.key === 'both' ? 'accepted' : NAME[s.key]} ${r.share}%`))}. Press the name again to see all.</>
  }
  const low = (key) => progressRows(data, key).filter((r) => r.share != null).sort((a, b) => a.share - b.share)[0]
  const slow = progressRows(data, 'both').filter((r) => r.days != null).sort((a, b) => b.days - a.days)[0]
  const [dt, both] = [low('dt'), low('both')]
  return <>Least done: <b>{dt.name}</b> in drive test ({dt.share}%) and <b>{both.name}</b> in both approvals ({both.share}%).{slow && <> Slowest: <b>{slow.name}</b>, {slow.days} days.</>}</>
}

function late(data, chosen) {
  const parts = STEPS.filter((s) => s.key !== 'both').map((s) => {
    const rows = lateRows(data, s.key)
    return [s, chosen == null ? rows[0] : rows.find((r) => r.id === chosen)]
  }).filter(([, r]) => r?.late > 0)
  if (!parts.length) return `Nothing waits more than ${data.late_after} days.`
  if (chosen != null) return <><b>{nameOf(data, chosen)}</b> has late: {words(parts.map(([s, r]) => `${fmtCount(r.late)} ${s.unit} in ${NAME[s.key]}`))}.</>
  return <>Most late: {parts.map(([s, r], i) => <span key={s.key}>{i > 0 && ', '}<b>{r.name}</b> in {NAME[s.key]} ({fmtCount(r.late)} {s.unit})</span>)}.</>
}

function monthly(data, chosen) {
  const now = STEPS.filter((s) => s.key !== 'both').map((s) => [s, monthRows(data, s.key, chosen).at(-1)])
  const short = now.filter(([, m]) => m.missed > 0).sort((a, b) => b[1].missed - a[1].missed), fine = now.filter(([, m]) => m.plan != null && !m.missed)
  return <>{chosen != null && <><b>{nameOf(data, chosen)}</b>, </>}<b>{now[0][1].label} so far</b>: {[
    ...short.map(([s, m]) => `${NAME[s.key]} ${m.missed} under the plan`), ...fine.map(([s]) => `${NAME[s.key]} on plan`)].join(', ')}.</>
}
