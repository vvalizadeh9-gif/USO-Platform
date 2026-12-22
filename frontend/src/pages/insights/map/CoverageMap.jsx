// The map card: one shape per province or CRA region, coloured by the share
// or the number the page shows, with the colours in its empty corner. The
// borders are OpenStreetMap's (ODbL, via geoBoundaries), see iranMap.json.
import { useEffect, useMemo, useState } from 'react'
import { usePointTip, useTip } from '../../../components/insights-kit/tip'
import { useSize } from '../../drivetest/dashboard/hooks'
import { baseLine, fmtValue, neighbour, shortName, spokenOf, tipOf, titleOf, toneOf } from './coverageMap'
import MapScale from './MapScale'
import { LABEL_PX, SEAS, placeLabels, seaBoxes } from './mapLabels'
import iranMap from './iranMap.json'

const [, , MAP_WIDTH, MAP_HEIGHT] = iranMap.viewBox.split(' ').map(Number)
/** A narrower card has no empty corner beside the map, so the map moves right. */
const WIDE_CARD = 1.3

/** True again once the fonts are in, so the labels are measured in Inter. */
function useFontsReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    document.fonts?.ready.then(() => live && setReady(true))
    return () => { live = false }
  }, [])
  return ready
}

/** The label of every shape at this size of the map. */
function useLabels({ shapes, rows, form, chosen, size }) {
  const fonts = useFontsReady()
  const scale = Math.min(size.w / MAP_WIDTH, size.h / MAP_HEIGHT) || 1
  const type = LABEL_PX / scale
  const labels = useMemo(() => {
    const items = rows.map((r) => ({ id: r.id, name: shortName(r.name), value: fmtValue(r, form), path: shapes[r.id]?.path, at: shapes[r.id]?.label }))
    return placeLabels(items.filter((i) => i.path), type, { chosen, taken: seaBoxes(type) })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fonts` changes the measured widths
  }, [shapes, rows, form, chosen, type, fonts])
  return { labels, type }
}

/**
 * @param {{ layer: object, measure: object, rows: object[], max: number, chosen: string | null, near: string | null,
 *   band: number | null, notes: React.ReactNode, onChoose: (id: string | null) => void, onNear: (id: string | null) => void,
 *   onBand: (i: number) => void }} props
 */
export default function CoverageMap({ layer, measure, rows, max, chosen, near, band, notes, onChoose, onNear, onBand }) {
  const [box, size] = useSize()
  const shapes = layer.shape === 'region' ? iranMap.regions : iranMap.provinces
  const { labels, type } = useLabels({ shapes, rows, form: measure.form, chosen, size })
  const tone = toneOf(layer, measure.state)
  const outlined = shapes[near ?? chosen]
  const lit = (row) => (chosen ? row.id === chosen : band == null || row.band === band)
  const classes = ['im-map', chosen && 'has-chosen', band != null && 'has-band'].filter(Boolean).join(' ')

  return (
    <section className="ik-card is-map" aria-labelledby="im-map-title">
      <header>
        <div>
          <h2 id="im-map-title">{titleOf(layer, measure.state)}</h2>
          <p>{baseLine(layer, measure.form)}</p>
        </div>
        {notes}
      </header>
      {/* The empty ground of the map lets go of the chosen place, as Esc does. */}
      <figure ref={box} data-tone={tone} data-testid={`map-${layer.key}`} onClick={(e) => { if (chosen && !e.target.closest('[data-shape], button')) onChoose(null) }}>
        <svg className={classes} viewBox={iranMap.viewBox} role="group" aria-labelledby="im-map-title"
          preserveAspectRatio={size.w / size.h < WIDE_CARD ? 'xMaxYMid' : 'xMidYMid'} style={{ '--im-type': `${type}px` }}>
          <defs>
            <pattern id="im-hatch" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(45)">
              <rect className="im-hatch-ground" width="9" height="9" />
              <path className="im-hatch-line" d="M0 0V9" />
            </pattern>
          </defs>
          <Shapes layer={layer} shapes={shapes} rows={rows} chosen={chosen} band={band} onChoose={onChoose} onNear={onNear} />
          {layer.shape === 'region' && (
            <g className="im-inner" aria-hidden="true">
              {Object.entries(iranMap.provinces).map(([id, shape]) => <path key={id} d={shape.path} />)}
            </g>
          )}
          {/* Above every shape, so no neighbour cuts it. */}
          {outlined && <path className={`im-ring${(near ?? chosen) === chosen ? ' is-on' : ''}`} d={outlined.path} aria-hidden="true" />}
          <g className="im-names" aria-hidden="true">
            {SEAS.map((sea) => <text key={sea.name} className="is-sea" x={sea.x} y={sea.y}>{sea.name}</text>)}
            {rows.map((row) => labels.has(row.id) && (
              <Label key={row.id} row={row} place={labels.get(row.id)} form={measure.form} dim={!lit(row)} />
            ))}
          </g>
        </svg>
        <MapScale layer={layer} measure={measure} rows={rows} max={max} band={band} onBand={onBand} />
      </figure>
    </section>
  )
}

/** One stop for the Tab key; the arrow keys go from shape to shape. */
function Shapes({ layer, shapes, rows, chosen, band, onChoose, onNear }) {
  const tip = useTip()
  const pointTip = usePointTip()
  const byId = new Map(rows.map((r) => [r.id, r]))
  const [last, setLast] = useState(null)
  const stop = [last, chosen].find((id) => byId.has(id)) ?? rows[0]?.id

  const onKeyDown = (e, id) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onChoose(id === chosen ? null : id)
      return
    }
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    const next = neighbour(shapes, rows.map((r) => r.id), id, e.key)
    if (next) e.currentTarget.parentElement.querySelector(`[data-shape="${CSS.escape(next)}"]`)?.focus()
  }

  return (
    <g className="im-shapes">
      {Object.entries(shapes).map(([id, shape]) => {
        const row = byId.get(id)
        if (!row) return <path key={id} d={shape.path} fillRule="evenodd" className="is-out" aria-hidden="true" />
        const content = tipOf(row.name, row.figures)
        const byFocus = tip(content)
        const byPointer = pointTip(content)
        const colour = row.band == null ? 'is-few' : `im-b${row.band}`
        return (
          <path key={id} d={shape.path} fillRule="evenodd" data-shape={id} data-band={row.band ?? undefined}
            className={[colour, id === chosen && 'is-on', band != null && row.band === band && 'is-lit'].filter(Boolean).join(' ')}
            role="button" tabIndex={id === stop ? 0 : -1} aria-pressed={id === chosen} aria-label={spokenOf(row, layer)}
            onClick={() => onChoose(id === chosen ? null : id)} onKeyDown={(e) => onKeyDown(e, id)}
            onMouseMove={(e) => { onNear(id); byPointer.onMouseMove(e) }}
            onMouseLeave={(e) => { onNear(null); byPointer.onMouseLeave(e) }}
            onFocus={(e) => { setLast(id); onNear(id); byFocus.onFocus(e) }}
            onBlur={(e) => { onNear(null); byFocus.onBlur(e) }} />
        )
      })}
    </g>
  )
}

function Label({ row, place, form, dim }) {
  if (place.hidden) return null
  const colour = place.halo || row.band == null ? 'has-halo' : `im-t${row.band}`
  return (
    <text className={`${colour}${dim ? ' is-dim' : ''}`} data-label={row.id}>
      {place.nameY != null && <tspan x={place.x} y={place.nameY}>{shortName(row.name)}</tspan>}
      <tspan className="is-value" x={place.x} y={place.valueY}>{fmtValue(row, form)}</tspan>
    </text>
  )
}
