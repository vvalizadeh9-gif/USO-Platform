import { useMemo, useState } from 'react'
import { GAPS, SEEN, STEPS, inT, percent, provincesOf, stepOf, sumOf, together, wholeOf } from '../../../pages/budget/model'
import { useWalk } from '../../../pages/budget/useWalk'
import { Pick, Words } from '../../kit/Controls'
import { Lines } from '../../kit/Figures'
import Run from '../../kit/Run'
import Symbol from '../../kit/Symbol'
import { TONE } from '../../kit/tones'
import { Empty } from '../../shell/States'
import Land from '../shared/Land'

const ALL = 'all', PALEST = 14, DARKEST = 96
const KINDS = [{ value: 'amounts', label: 'Amounts' }, { value: 'gaps', label: 'Gaps' }]

/** Each province as dark as its amount. */
const shadeOf = (amount, most, color) => amount >= SEEN && `color-mix(in srgb, ${color} ${(PALEST + (DARKEST - PALEST) * (amount / most)).toFixed(1)}%, var(--uep-hm-card))`

function rowOf(province, { by, whole, iran }) {
  const amount = province[by.key], done = by.of ? province[by.less] : amount, all = whole.all ? amount : province[whole.key]
  return {
    key: province.id, name: province.name, n: amount, of: all, text: inT(amount), more: percent(amount, whole.all ? iran : all), isLate: Boolean(by.of),
    parts: [{ n: done, tone: by.of ? stepOf(by.less).color : by.color }, { n: Math.max(0, all - done), tone: by.of ? TONE.badPale : TONE.rest }],
  }
}

/** Which province did what, in one year or in all of them; Play goes through the years. */
export function ProvincesPage({ model: { provinces, years }, onOpen }) {
  const { year, play, onYear, onPlay } = useWalk(years), [kind, setKind] = useState('amounts'), [picked, setPicked] = useState({ amounts: 'air', gaps: 'gok' })
  const list = useMemo(() => provincesOf(provinces, year == null ? null : years.indexOf(year)), [provinces, years, year]), all = useMemo(() => together(list), [list])
  const options = kind === 'gaps' ? GAPS : STEPS, by = options.find(({ key }) => key === picked[kind]), byId = new Map(list.map((one) => [one.id, one]))
  const sorted = [...list].sort((a, b) => b[by.key] - a[by.key]), seen = sorted.filter((one) => one[by.key] >= SEEN), most = Math.max(1, sorted[0]?.[by.key] ?? 0)
  const base = { by, whole: wholeOf(by), iran: all[by.key] }, others = sorted.length - seen.length
  const open = (id) => byId.has(id) && onOpen(year ?? undefined, id)
  return (
    <div className="pn-fit">
      <div className="pn-tools">
        <Pick label="Year" value={String(year ?? ALL)} options={[{ value: ALL, label: 'All years' }, ...years.map((y) => ({ value: String(y), label: String(y) }))]} onChange={(value) => onYear(value === ALL ? null : Number(value))} />
        <button type="button" className="pn-round is-dark" aria-label={play ? 'Stop' : 'Play the years'} onClick={onPlay}><Symbol name={play ? 'pause' : 'play'} size={20} /></button>
        <Words label="Show" options={KINDS} value={kind} onChange={setKind} />
      </div>
      <section className="pn-card pn-grow is-map"><Land fillOf={(id) => shadeOf(byId.get(id)?.[by.key] ?? 0, most, by.color)} onPress={open} /></section>
      <section className="pn-card pn-grow is-long">
        <Pick label="Amount" value={by.key} options={options.map(({ key, name }) => ({ value: key, label: `${name}, ${inT(all[key])} T` }))} onChange={(key) => setPicked((old) => ({ ...old, [kind]: key }))} />
        <Run label="Amounts of the provinces">
          {seen.length ? <Lines label="Provinces in order" rows={seen.map((one) => ({ ...rowOf(one, base), onPress: () => open(one.id) }))} /> : <Empty title="Nothing here yet" />}
        </Run>
        <p className="pn-sum"><span>{others} others, {inT(sumOf(sorted.slice(seen.length), by.key))}</span><button type="button" onClick={() => onOpen(year ?? undefined, null)}>All Iran</button></p>
      </section>
    </div>
  )
}
