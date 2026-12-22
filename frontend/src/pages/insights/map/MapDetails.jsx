// The arrow of the map: what is pending for this layer and place, why, for
// how long and with whom. The panel, its village list and its file are those
// of Status (UEP-76), opened on the map's own selection.
import { useState } from 'react'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import DetailsPanel from '../status/DetailsPanel'
import { fileName, pendingSelection } from './coverageMap'

/**
 * @param {{ model: { layer: object, place: object | null }, mayExport: boolean, onClose: () => void }} props
 */
export default function MapDetails({ model, mayExport, onClose }) {
  const { layer, place } = model
  const [drill, setDrill] = useState(() => ({
    name: place ? `${layer.pending}, ${place.name}` : layer.pending,
    base: pendingSelection(layer, place),
  }))
  const { busy, save } = useFileExport()
  const words = [drill.name, ...(drill.path ?? []).map((step) => step.name)]
  const exportSelection = (params) => save('/kpi/status/panel/villages.xlsx', params, fileName(words, 'xlsx'), { rename: true })
  return (
    <DetailsPanel drill={drill} setDrill={setDrill} scopeParams={{}} onClose={onClose}
      onExport={mayExport ? exportSelection : undefined} exporting={busy} />
  )
}
