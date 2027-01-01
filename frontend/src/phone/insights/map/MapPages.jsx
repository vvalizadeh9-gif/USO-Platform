import { useState } from 'react'
import {
  SHAPE_WORDS, bandNames, figuresOf, firstSort, fmtNumber, fmtShare, isBehind, shortName, sizeOf, sortRows, titleOf, toneOf,
} from '../../../pages/insights/map/coverageMap'
import iranMap from '../../../pages/insights/map/iranMap.json'
import { driftNote } from '../../../pages/insights/map/useMapModel'
import { Pick } from '../../kit/Controls'
import { RoundButton } from '../../kit/Heads'
import { Legend, Lines } from '../../kit/Figures'
import Run from '../../kit/Run'
import { TONE } from '../../kit/tones'
import Land from '../shared/Land'

const toneVar = (layer, state, band) => (band == null ? 'var(--uep-map-hatch)' : `var(--uep-map-${toneOf(layer, state)}-${band})`)
const LINE_TONE = { air: TONE.air, done: TONE.good, pending: TONE.wait }

const shapesOf = (layer) => (layer.shape === 'region' ? iranMap.regions : iranMap.provinces)

/** The four colours, with what the first and the last one mean. */
function Scale({ model: { layer, measure, rows, scale } }) {
  const names = bandNames(measure.form, scale), hasFew = rows.some(({ band }) => band == null)
  return (
    <p className="pn-scale">
      <span>{names[0]}</span>
      {names.map((name, i) => <i key={name} title={name} style={{ background: toneVar(layer, measure.state, i) }} />)}
      <span>{names.at(-1)}</span>
      {hasFew && <><i style={{ background: toneVar(layer, measure.state, null) }} /><span>Too few</span></>}
    </p>
  )
}

/** Every step of one place, in villages and in sites, against the country. */
function Steps({ row, total, isPlace, names, layer, layers, onLayer }) {
  const whole = sizeOf(row, 'total'), { national } = names
  return (
    <table className="pn-steps">
      <thead><tr><th scope="col"><span className="pn-hush">Step</span></th><th scope="col">Villages</th><th scope="col">Sites</th><th scope="col" colSpan={2}>{isPlace && <><u aria-hidden="true" />{national}</>}</th></tr></thead>
      <tbody>
        <tr><th scope="row">{names.total}</th><td>{fmtNumber(whole.villages)}</td><td>{fmtNumber(whole.sites)}</td><td /><td /></tr>
        {layers.map((step) => {
          const size = sizeOf(row, step.key), { rate } = figuresOf(row, step.key), goal = isPlace ? figuresOf(total, step.key).rate : null
          return (
            <tr key={step.key} className={step.key === layer.key ? 'is-on' : undefined}>
              <th scope="row"><button type="button" aria-pressed={step.key === layer.key} onClick={() => onLayer(step.key)}>{step.name}</button></th>
              <td>{fmtNumber(size.villages)}</td><td>{fmtNumber(size.sites)}</td>
              <td><i aria-hidden="true" style={{ '--n': `${rate ?? 0}%`, '--goal': `${goal ?? 0}%`, '--tone': LINE_TONE[step.tone] }}>{goal != null && <u />}</i></td>
              <td className={isBehind(rate, goal) ? 'pn-late' : undefined}>{fmtShare(rate)}{goal != null && <span className="pn-hush">, {national} {fmtShare(goal)}</span>}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function About({ place, shape, isRegion }) {
  const rank = place.rank ? `${place.rank} of ${place.outOf}` : 'Too few'
  return <small>{shape === 'province' && <bdi lang="fa">{place.id}</bdi>}{[!isRegion && place.row.region, rank].filter(Boolean).join(', ')}</small>
}

/** The map, and under it the chosen place in full. */
export function MapPicture({ model, onChoose, onLayer, onOpen }) {
  const { layer, layers, measure, data, rows, place, names } = model, words = SHAPE_WORDS[layer.shape], note = driftNote(data.provinces)
  const byId = new Map(rows.map((row) => [row.id, row]))
  const places = [{ value: '', label: names.whole }, ...[...rows].sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => ({ value: id, label: name }))]
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-map" aria-label={titleOf(layer, measure.state)}>
        <Land shapes={shapesOf(layer)} chosen={place?.id} fillOf={(id) => byId.has(id) && toneVar(layer, measure.state, byId.get(id).band)}
          onPress={(id) => byId.has(id) && onChoose(place?.id === id ? null : id)} />
        <Scale model={model} />
        {note && <p className="pn-hint">{note}</p>}
      </section>
      <section className="pn-card pn-about">
        <div className="pn-head">
          <Pick label={words.title} value={place?.id ?? ''} options={places} onChange={(id) => onChoose(id || null)} />
          {place ? <About place={place} shape={layer.shape} isRegion={layer.shape === 'region'} /> : <small>{rows.length} {rows.length === 1 ? words.one : words.many}</small>}
          <RoundButton line="arrow" label={`${layer.pending}, ${place?.name ?? names.whole}: open the details`} onClick={onOpen} />
        </div>
        <Steps row={place ? place.row : data.total} total={data.total} isPlace={Boolean(place)} names={names} layer={layer} layers={layers} onLayer={onLayer} />
      </section>
    </div>
  )
}

const ORDERS = [
  { value: 'rate -1', label: 'Highest share' }, { value: 'rate 1', label: 'Lowest share' },
  { value: 'count -1', label: 'Highest number' }, { value: 'count 1', label: 'Lowest number' }, { value: 'name 1', label: 'By name' },
]

/** Every province or CRA region of the map as a line; a press shows it on the map. */
export function PlacesPage({ model, onPlace }) {
  const { layer, measure, rows, unplaced, total } = model, first = firstSort(measure)
  const [order, setOrder] = useState(null), sort = order ?? `${first.key} ${first.dir}`, [key, dir] = sort.split(' ')
  const isPending = measure.state === 'pending', tone = LINE_TONE[toneOf(layer, measure.state)]
  const lineOf = (row, isPlaced) => {
    const isBad = isPlaced && !row.figures.few && isBehind(row.rate, total.rate, measure.state), gap = isBad && !isPending ? total.rate - row.rate : 0
    return {
      key: row.id, name: shortName(row.name), note: row.figures.few ? 'too few to compare' : undefined, n: row.rate ?? 0, text: fmtNumber(row.count), more: fmtShare(row.rate), isMoreBad: isBad,
      goal: isPlaced ? total.rate ?? undefined : undefined, onPress: isPlaced ? () => onPlace(row.id) : undefined,
      parts: [{ n: row.rate ?? 0, tone: isPlaced && !row.figures.few ? tone : TONE.none }, { n: gap, tone: TONE.badPale }],
    }
  }
  const lines = [...sortRows(rows, { key, dir: Number(dir) }).map((row) => lineOf(row, true)), ...unplaced.map((row) => lineOf(row, false))]
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-long">
        <div className="pn-head"><Legend items={[[titleOf(layer, measure.state), tone], [total.name, TONE.ink, 'is-tick']]} /><Pick label="Order" value={sort} options={ORDERS} onChange={setOrder} /></div>
        <Run label="Places in order"><Lines label={SHAPE_WORDS[layer.shape].title} max={Math.max(1, total.rate ?? 0, ...rows.map((row) => row.rate ?? 0))} rows={lines} /></Run>
        <p className="pn-sum"><span>{total.name}, {layer.unit}</span><b>{fmtNumber(total.count)}</b><em>{fmtShare(total.rate)}</em></p>
      </section>
    </div>
  )
}
