import { useCallback, useState } from 'react'
import api from '../../../api/client'
import { useToast } from '../../../context/ToastContext'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'
import { fileName, titleOf } from './coverageMap'

const placeParams = ({ layer, place }) => (place ? { [layer.shape]: place.id } : {})

/** The workbook is the server's; its villages are those of the chosen place. */
async function saveExcel(model) {
  const res = await api.get('/gaps/map/export.xlsx', { params: placeParams(model), responseType: 'blob' })
  saveBlob(res.data, filenameFrom(res.headers, fileName([model.place?.name], 'xlsx')))
}

/** The PDF is drawn here, from what the page shows. Its library and fonts
 * are loaded only now. */
async function savePdf(model) {
  const { buildMapPdf } = await import('./mapPdf')
  saveBlob(await buildMapPdf(model), fileName([titleOf(model.layer, model.measure.state), model.place?.name], 'pdf'))
}

const SAVERS = { excel: saveExcel, pdf: savePdf }
const reason = (kind, err) => (kind === 'excel' ? describeBlobError(err) : 'The PDF could not be made. Please try again.')

/** @returns {{ busy: boolean, save: (kind: 'excel' | 'pdf') => Promise<void> }} */
export function useMapExport(model) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const save = useCallback(async (kind) => {
    setBusy(true)
    try {
      await SAVERS[kind](model)
    } catch (err) {
      toast.error('Export failed', await reason(kind, err))
    } finally {
      setBusy(false)
    }
  }, [model, toast])
  return { busy, save }
}
