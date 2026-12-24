// Insights › Map (UEP-77): where the programme is done and where it is
// pending, one layer at a time. Left the map; right the chosen place step by
// step, and every province or CRA region. Figures from `GET /gaps/map`.
import { useEffect, useMemo, useState } from 'react'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { useFetch } from '../../drivetest/dashboard/hooks'
import CoverageMap from './CoverageMap'
import MapDetails from './MapDetails'
import PlaceCard from './PlaceCard'
import PlacesList from './PlacesList'
import { FORMS, LAYERS, STATES, figuresOf, firstSort, nextSort, regionDrift, rowsFor, unplacedRows } from './coverageMap'
import iranMap from './iranMap.json'
import { useMapExport } from './useMapExport'
import { useMapView } from './useMapView'
import '../../../styles/map-page.css'

const NO_PARAMS = {}
const LAYER_WORDS = LAYERS.map(({ key, tab }) => ({ value: key, label: tab }))
const FILES = [
  { key: 'excel', name: 'Excel', hint: 'Provinces, CRA regions, villages' },
  { key: 'pdf', name: 'PDF', hint: 'This map on one A4 page' },
]

/** What the whole is called: an account with its own area never sees the country. */
const namesOf = (scoped) => (scoped ? { whole: 'Your area', national: 'Your area' } : { whole: 'Whole country', national: 'National' })

/** Everything the page and its files show, worked out once. */
function useModel(data, view) {
  const { layer, measure, place: placeId } = view
  return useMemo(() => {
    if (!data) return null
    const { rows, max } = rowsFor(data, layer, measure)
    const whole = figuresOf(data.total, layer.key)
    const names = namesOf(data.scoped)
    return {
      layer, measure, data, rows, max, names,
      unplaced: unplacedRows(data, layer, measure),
      place: rows.find((r) => r.id === placeId) ?? null,
      total: { name: names.national, count: whole[measure.state], rate: measure.state === 'pending' ? whole.pendingRate : whole.rate },
    }
  }, [data, layer, measure, placeId])
}

/** The search finds the places of the map before anything else. */
function useSearchPlaces(data, showProvince) {
  return useMemo(() => ({
    label: 'On this map',
    items: (data?.provinces ?? []).filter((p) => p.key).map((p) => ({
      key: `map:${p.key}`, label: p.name, meta: p.key, onPick: () => showProvince(p.key),
    })),
  }), [data, showProvince])
}

export default function MapPage() {
  const { user } = useAuth()
  const view = useMapView()
  const { layer, measure } = view
  const { data, error, reload } = useFetch('/gaps/map', NO_PARAMS)
  const model = useModel(data, view)
  const [details, setDetails] = useState(false)
  const { busy, save } = useMapExport(model)
  const mayExport = can(user, FEATURE.EXPORTS)
  const here = useSearchPlaces(data, view.showProvince)

  return (
    <InsightsPage
      title="Map"
      view={[layer.key, measure.state, measure.form, model?.place?.id].join('|')}
      switcher={<WordSwitch label="Map of" options={LAYER_WORDS} value={layer.key} onChange={view.setLayer} />}
      filters={(
        <>
          <WordSwitch label="Show" options={STATES} value={measure.state} onChange={(state) => view.setMeasure({ state })} />
          <WordSwitch label="Show as" options={FORMS} value={measure.form} onChange={(form) => view.setMeasure({ form })} />
        </>
      )}
      onExport={mayExport && model ? save : undefined}
      exports={FILES}
      exporting={busy}
      here={here}
    >
      {error && <InsightsFailed error={error} onRetry={reload} what="The map" />}
      {!error && !model && <MapBones />}
      {!error && model && <Board model={model} view={view} paused={details} onOpen={() => setDetails(true)} />}
      {details && model && <MapDetails model={model} mayExport={mayExport} onClose={() => setDetails(false)} />}
    </InsightsPage>
  )
}

function Board({ model, view, paused, onOpen }) {
  const { layer, measure, data, rows, max, names, unplaced, place, total } = model
  const { choose } = view
  const [near, setNear] = useState(null)
  const [band, setBand] = useState(null)
  const [sort, setSort] = useState(() => firstSort(measure))
  // The colours and the list start again when the map shows something else.
  useEffect(() => setBand(null), [layer, measure])
  useEffect(() => setSort(firstSort(measure)), [measure])
  useEffect(() => setNear(null), [layer])
  useEscape(paused || (band == null && !place), () => (band != null ? setBand(null) : choose(null)))

  const chosen = place?.id ?? null
  const shared = { layer, measure, rows, chosen, near, onChoose: choose, onNear: setNear }
  return (
    <div className="im-board" data-testid="map-page">
      <CoverageMap {...shared} max={max} band={band} notes={<DriftNote provinces={data.provinces} />}
        onBand={(i) => setBand((now) => (now === i ? null : i))} />
      <PlaceCard layer={layer} place={place} data={data} shapes={rows.length} names={names}
        persian={layer.shape === 'province' ? place?.id : undefined} onLayer={view.setLayer} onClear={() => choose(null)} onOpen={onOpen} />
      <PlacesList {...shared} unplaced={unplaced} total={total} sort={sort} onSort={(key) => setSort((now) => nextSort(now, key))} />
    </div>
  )
}

/** Esc first puts out the lit colour, then lets go of the place. Not while
 * typing, in a menu or in the details. */
function useEscape(off, run) {
  useEffect(() => {
    if (off) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (e.target.closest?.('input, textarea, [role="menu"], [role="listbox"], [role="dialog"]')) return
      run()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
}

/** Said when a province changed its CRA region after the map was drawn. */
function DriftNote({ provinces }) {
  const drift = regionDrift(provinces ?? [], iranMap)
  if (!drift.length) return null
  return (
    <p className="im-notes" data-testid="map-drift">
      {drift.map((d) => `${d.name} is now in ${d.now}`).join(', ')}. The figures follow this; the borders on the map do not yet.
    </p>
  )
}

function MapBones() {
  return (
    <>
      <div className="im-board">
        {['map', 'place', 'places'].map((area) => <div key={area} className={`ik-card ik-bones is-${area}`}><i /><i /></div>)}
      </div>
      <p className="sr-only" role="status">Loading the map</p>
    </>
  )
}
