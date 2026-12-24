import { useEffect, useMemo, useState } from 'react'
import InsightsCard from '../../components/insights-kit/InsightsCard'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { usePointTip } from '../../components/insights-kit/tip'
import { useSize } from '../drivetest/dashboard/hooks'
import IRAN from '../insights/map/iranMap.json'
import { LABEL_PX, SEAS, placeLabels, seaBoxes } from '../insights/map/mapLabels'
import { GAPS, INK, SEEN, STEPS, count, inT, percent, provincesOf, stepOf, sumOf, together } from './model'
import { Line, Tick } from './parts'
import { pressable } from './pressable'

const [, , MAP_W, MAP_H] = IRAN.viewBox.split(' ').map(Number)
const KINDS = [{ value: 'amounts', label: 'Amounts' }, { value: 'gaps', label: 'Gaps' }]
/** How long Play stays on a year. */
const YEAR_MS = 1500
const START_MS = 200
const width = (part, all) => `${all > 0 ? Math.max(0, Math.min(100, (part / all) * 100)) : 0}%`

/** How much of the colour the smallest and the biggest amount get, in percent; above LIGHT_TEXT the label is white. */
const PALEST = 14, DARKEST = 96, LIGHT_TEXT = 52
/** Iran, each province as dark as its amount. */
function IranMap({ list: all, by, chosen, onChoose, tipOf }) {
  const list = all.filter((p) => IRAN.provinces[p.id])
  const [box, size] = useSize()
  const [near, setNear] = useState(null)
  const point = usePointTip()
  const most = Math.max(...list.map((p) => p[by.key]), 1)
  // The label size in the units of the map, so it is LABEL_PX on screen.
  const type = LABEL_PX / (Math.min(size.w / MAP_W, size.h / MAP_H) || 1)
  const depth = (v) => (v < SEEN ? 0 : PALEST + (DARKEST - PALEST) * (v / most))
  const labels = placeLabels(list.filter((p) => p[by.key] >= SEEN).map((p) => {
    const { path, label } = IRAN.provinces[p.id]
    return { id: p.id, name: p.name, value: inT(p[by.key]), path, at: label }
  }), type, { chosen, taken: seaBoxes(type) })
  const ring = IRAN.provinces[near ?? chosen]
  const toggle = (id) => onChoose(chosen === id ? null : id)
  return (
    <figure ref={box} className="bu-iran" onClick={(e) => { if (!e.target.closest('[role=button]')) onChoose(null) }}>
      <svg viewBox={IRAN.viewBox} role="group" aria-label={`${by.name} of each province`} style={{ '--type': `${type}px` }}>
        {list.map((p) => {
          const tip = point(tipOf(p)), [x, y] = IRAN.provinces[p.id].label
          return <path key={p.id} d={IRAN.provinces[p.id].path} fillRule="evenodd"
            {...pressable(chosen === p.id, `${p.name}, ${by.name} ${inT(p[by.key])} trillion rial`, () => toggle(p.id))}
            style={{ '--d': `${Math.round((x + y) * 0.35)}ms`, fill: `color-mix(in srgb, ${by.color} ${depth(p[by.key]).toFixed(1)}%, var(--uep-bu-empty))` }}
            onMouseMove={(e) => { setNear(p.id); tip.onMouseMove(e) }} onMouseLeave={(e) => { setNear(null); tip.onMouseLeave(e) }} onFocus={() => setNear(p.id)} onBlur={() => setNear(null)} />
        })}
        {ring && <path className="bu-ring" d={ring.path} />}
        {SEAS.map((s) => <text key={s.name} className="is-sea" x={s.x} y={s.y}>{s.name}</text>)}
        {list.map((p) => {
          const at = labels.get(p.id)
          return at && !at.hidden && <text key={p.id} className={`${at.halo ? 'has-halo' : depth(p[by.key]) > LIGHT_TEXT ? 'is-light' : ''}`}>{at.nameY != null && <tspan x={at.x} y={at.nameY}>{p.name}</tspan>}<tspan className="is-value" x={at.x} y={at.valueY}>{inT(p[by.key])}</tspan></text>
        })}
      </svg>
      <figcaption><span>0</span><i style={{ '--k': by.color }} /><span>{inT(most)} T</span></figcaption>
    </figure>
  )
}

const WHOLE = { air: 'used', dt: 'drive test', ok: 'accepted' }
/** What the share of a row is a share of: used and assigned of all Iran, a later
 * step of what the province used, a gap of the step it is a part of. */
const wholeOf = (by) => {
  if (by.of) return { key: by.of, name: WHOLE[by.of] }
  return by.key === 'air' || by.key === 'asg' ? { key: by.key, name: 'all Iran', all: true } : { key: 'air', name: 'used' }
}

/** The provinces from the biggest down, as many as fit; the rest together in the last row. */
function Ranking({ list, by, chosen, onChoose, tipOf }) {
  const [box, size] = useSize()
  const tip = usePointTip()
  const whole = wholeOf(by), sorted = [...list].sort((a, b) => b[by.key] - a[by.key])
  const fit = Math.max(4, Math.floor((size.h - 22) / (size.h < 380 ? 24 : 27)) - 1)
  const top = sorted.filter((p) => p[by.key] >= SEEN).slice(0, fit), rest = sorted.slice(top.length)
  const most = Math.max(...sorted.map((p) => p[whole.key]), 1), iran = sumOf(sorted, by.key), done = by.of ? by.less : by.key
  if (!top.length) return <p ref={box} className="bu-none">Nothing here yet.</p>
  return (
    <ol ref={box} className="bu-rank" aria-label="Provinces in order">
      <li className="is-head">T and % of {whole.name}</li>
      {top.map((p, i) => (
        <li key={p.id}>
          <button type="button" aria-pressed={chosen === p.id} onClick={() => onChoose(chosen === p.id ? null : p.id)} {...tip(tipOf(p))}>
            <small>{i + 1}</small><span>{p.name}</span>
            <u>
              <s className={by.of ? 'is-gap' : ''} style={{ width: width(p[whole.key], most) }}>
                <i style={{ width: width(p[done], p[whole.key]), '--k': stepOf(done).color }}>{!by.of && <em style={{ width: width(p.extra[by.key], p[by.key]) }} />}</i>
              </s>
            </u>
            <b className={by.of ? 'is-gap' : ''}>{inT(p[by.key])}</b><small>{percent(p[by.key], whole.all ? iran : p[whole.key])}</small>
          </button>
        </li>
      ))}
      {rest.length > 0 && <li className="is-rest"><small /><span>{rest.length} others</span><u /><b>{inT(sumOf(rest, by.key))}</b><small /></li>}
    </ol>
  )
}

/** The years as a line to walk along; Play goes through them. */
function Span({ years, year, onYear, play, onPlay }) {
  return (
    <div className="bu-span" role="group" aria-label="Year">
      <button type="button" className="is-play" onClick={onPlay}>{play ? 'Stop' : 'Play'}</button>
      <button type="button" aria-pressed={year == null} onClick={() => onYear(null)} aria-label="All years">All</button>
      {years.map((y) => <button key={y} type="button" aria-pressed={year === y} onClick={() => onYear(y)}>{y}</button>)}
    </div>
  )
}

/** One year or all of them (null), and Play: every year in turn, then all again. */
function useWalk(years) {
  const [year, setYear] = useState(null)
  const [play, setPlay] = useState(false)
  useEffect(() => {
    if (!play) return undefined
    const timer = setTimeout(() => {
      const next = year == null ? years[0] : years[years.indexOf(year) + 1]
      if (next == null) setPlay(false)
      setYear(next ?? null)
    }, year == null ? START_MS : YEAR_MS)
    return () => clearTimeout(timer)
  }, [play, year, years])
  return {
    year, play,
    onYear: (y) => { setPlay(false); setYear(y) },
    onPlay: () => { if (!play && year === years.at(-1)) setYear(years[0]); setPlay(!play) },
  }
}

const tipOf = (p) => ({ title: p.name, rows: [...STEPS.map((s) => ({ label: s.name, value: inT(p[s.key]) })), { label: 'Extra cost in used', value: inT(p.extra.air) }] })
const still = (part, words) => (part >= SEEN ? `${inT(part)} ${words}` : undefined)

/** The account of one province, or of all Iran. */
function ProvinceAccount({ one, all, allocated, span }) {
  const p = one ?? all
  return (
    <div className="bu-account">
      {one ? <Line name="Assigned" note={span} value={p.asg} className="is-top" /> : <><Line name="Allocated" note={span} value={allocated} className="is-top" /><Line name="Assigned" value={p.asg} /></>}
      <Line name="Used" note={`${count(p.jobs)} jobs`} value={p.air} />
      <Line name="Extra cost" note="part of used" value={p.extra.air} />
      <Line name="Drive test" note={still(p.gdt, 'to test')} value={p.dt} />
      <Line name="Accepted" note={still(p.gok, 'not yet')} value={p.ok} />
      <Line name="Depreciated" value={p.dep} className="is-sum" />
      <Line name="To depreciate" value={p.gdep} className="is-end is-late" />
    </div>
  )
}

function Marks({ by }) {
  if (by.of) return <><span><i className="bu-key is-fill" style={{ '--k': stepOf(by.less).color }} />{stepOf(by.less).name}</span><span><i className="bu-key is-red" />{by.name}</span></>
  return <>{!wholeOf(by).all && <span><i className="bu-key is-area" />Used</span>}<span><i className="bu-key is-stripe" />Extra cost</span></>
}

/** Which province did what: the map, the order, and the account of one province. */
export default function ProvincesView({ provinces, rows, years }) {
  const [kind, setKind] = useState('amounts')
  const [step, setStep] = useState('air')
  const [gap, setGap] = useState('gok')
  const [chosen, setChosen] = useState(null)
  const { year, ...walk } = useWalk(years)
  const at = year == null ? null : years.indexOf(year)
  const list = useMemo(() => provincesOf(provinces, at), [provinces, at])
  const all = useMemo(() => together(list), [list])
  const gaps = kind === 'gaps', options = gaps ? GAPS : STEPS, by = options.find((o) => o.key === (gaps ? gap : step))
  const allocated = at == null ? sumOf(rows, 'budget') : rows[at].budget, span = year ?? 'all years'
  const one = list.find((p) => p.id === chosen)
  const three = [...list].sort((a, b) => b[by.key] - a[by.key]).slice(0, 3)
  const shared = { list, by, chosen, onChoose: setChosen, tipOf }
  return (
    <div className="bu-board">
      <InsightsCard area="years" title="By province"
        tools={<div className="bu-tools"><Span years={years} year={year} {...walk} /><WordSwitch small label="Show" options={KINDS} value={kind} onChange={setKind} /></div>}>
        <div className="bu-checks" role="radiogroup" aria-label="Color the map by">
          <label className="is-fixed" title="One amount for the whole country, not divided over the provinces">
            <input type="checkbox" checked disabled /><Tick color={INK} /><span>Allocated budget<small><b>{inT(allocated)}</b> all Iran</small></span>
          </label>
          {options.map((o) => (
            <label key={o.key} className="is-one">
              <input type="radio" name="budget-by" checked={o === by} onChange={() => (gaps ? setGap : setStep)(o.key)} /><Tick color={o.color} />
              <span>{o.name}<small><b>{inT(all[o.key])}</b> {year ? `in ${year}` : 'in total'}</small></span>
            </label>
          ))}
        </div>
        <div className="bu-both"><IranMap {...shared} /><Ranking {...shared} /></div>
        <p className="bu-foot">
          <b>{all[by.key] >= SEEN ? `${three.map((p) => p.name).join(', ')}: ${percent(sumOf(three, by.key), all[by.key])} of ${by.name.toLowerCase()}` : `${by.name}: nothing in ${span}`}</b>
          <Marks by={by} />
        </p>
      </InsightsCard>
      <InsightsCard area="held" title={one?.name ?? 'All Iran'}><ProvinceAccount one={one} all={all} allocated={allocated} span={span} /></InsightsCard>
    </div>
  )
}
