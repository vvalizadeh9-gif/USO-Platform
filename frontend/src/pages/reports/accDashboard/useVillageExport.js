import { useCallback, useState } from 'react'
import api from '../../../api/client'
import { useToast } from '../../../context/ToastContext'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'

/** Saves the villages of a selection as an Excel file, one row per village.
 * @returns {{ busy: boolean, save: (params: object) => Promise<void> }} */
export function useVillageExport() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const save = useCallback(async (params) => {
    setBusy(true)
    try {
      const res = await api.get('/acceptance/dashboard/export', { params, paramsSerializer: { indexes: null }, responseType: 'blob' })
      saveBlob(res.data, filenameFrom(res.headers, 'acceptance-villages.xlsx'))
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err))
    } finally {
      setBusy(false)
    }
  }, [toast])
  return { busy, save }
}
