import { useCallback, useState } from 'react'
import api from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { describeBlobError, filenameFrom, saveBlob } from '../../lib/download'

/** Saves a file the server builds; a failure is told in a toast.
 * @returns {{ busy: boolean, save: (path: string, params: object, fallbackName: string) => Promise<void> }} */
export function useFileExport() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const save = useCallback(async (path, params, fallbackName) => {
    setBusy(true)
    try {
      const res = await api.get(path, { params, paramsSerializer: { indexes: null }, responseType: 'blob' })
      saveBlob(res.data, filenameFrom(res.headers, fallbackName))
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err))
    } finally {
      setBusy(false)
    }
  }, [toast])
  return { busy, save }
}
