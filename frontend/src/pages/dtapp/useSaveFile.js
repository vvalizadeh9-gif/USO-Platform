import { useCallback } from 'react'
import api from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { describeBlobError, filenameFrom, saveBlob } from '../../lib/download'

/** Saves one file of the server on the person's computer. */
export function useSaveFile() {
  const toast = useToast()
  return useCallback(async (url, name) => {
    try {
      const res = await api.get(url, { responseType: 'blob' })
      saveBlob(res.data, filenameFrom(res.headers, name))
    } catch (err) {
      toast.error('Download failed', await describeBlobError(err))
    }
  }, [toast])
}
