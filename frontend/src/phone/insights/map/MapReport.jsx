import { useState } from 'react'
import { FORMS, LAYERS, STATES, fileName, pendingSelection, titleOf } from '../../../pages/insights/map/coverageMap'
import { makePdf, placeParams } from '../../../pages/insights/map/useMapExport'
import { useMapModel } from '../../../pages/insights/map/useMapModel'
import { useMapView } from '../../../pages/insights/map/useMapView'
import { Pick, Words } from '../../kit/Controls'
import { changed, useLayers, useSearch } from '../../shell/history'
import ExportSheet from '../../shell/ExportSheet'
import { Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import Report from '../shared/Report'
import StatusDetails from '../status/StatusDetails'
import { MapPicture, PlacesPage } from './MapPages'

const PLACE_KEYS = { province: 'province', region: 'region' }
const LAYER_WORDS = LAYERS.map(({ key, tab }) => ({ value: key, label: tab }))
const KINDS = [{ value: 'excel', label: 'Excel' }, { value: 'pdf', label: 'PDF' }]

/** Excel of the server, or the PDF that the phone draws from this page. */
function MapFiles({ model }) {
  const [kind, setKind] = useState('excel'), { layer, measure, place, names } = model
  const file = kind === 'excel'
    ? { title: 'Map, Excel', note: `Provinces, CRA regions, villages, ${place?.name ?? names.whole}`, name: fileName([place?.name], 'xlsx'), path: '/gaps/map/export.xlsx', params: placeParams(model) }
    : { title: 'Map, PDF', note: `${titleOf(layer, measure.state)}, this map on one A4 page`, make: () => makePdf(model) }
  return <ExportSheet key={kind} file={file}><Words label="File" options={KINDS} value={kind} onChange={setKind} /></ExportSheet>
}

/** The map on a phone: the country in one colour with the pressed place in
 * full under it, and every place as a list. */
export default function MapReport() {
  const read = useRead('/gaps/map'), view = useMapView(), { layer, measure } = view, model = useMapModel(read.data, view)
  const { view: over, sheet, openView } = useLayers(), [params, write] = useSearch()
  if (over) return <StatusDetails view={over} parent="/reports/map" file="UEP-Map-villages.xlsx" />

  const { place } = model ?? {}
  const openPending = () => openView({ name: 'details', drill: { name: place ? `${layer.pending}, ${place.name}` : layer.pending, base: pendingSelection(layer, place) } })
  const showOnMap = (id) => write(changed(params, { page: 'map', [PLACE_KEYS[layer.shape]]: id }), { push: true })
  const tools = (
    <div className="pn-tools">
      <Pick label="Map of" options={LAYER_WORDS} value={layer.key} onChange={view.setLayer} />
      <Words label="Show" options={STATES} value={measure.state} onChange={(state) => view.setMeasure({ state })} />
      <Words label="Show as" options={FORMS} value={measure.form} onChange={(form) => view.setMeasure({ form })} />
    </div>
  )
  const page = (key, label, draw) => ({ key, label, draw: () => <Loaded read={read}>{draw}</Loaded> })
  const pages = [
    page('map', 'Map', () => <MapPicture model={model} onChoose={view.choose} onLayer={view.setLayer} onOpen={openPending} />),
    page('places', layer.shape === 'region' ? 'CRA regions' : 'Provinces', () => <PlacesPage model={model} onPlace={showOnMap} />),
  ]
  return (
    <Report title="Map" pages={pages} switcher={tools} exportSheet="map-files">
      {sheet?.name === 'map-files' && model && <MapFiles model={model} />}
    </Report>
  )
}
