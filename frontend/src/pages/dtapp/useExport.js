import { useCallback, useState } from 'react'
import api from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { FEATURE, can } from '../../lib/access'
import { describeBlobError, filenameFrom, saveBlob } from '../../lib/download'

/**
 * The Excel file of what a page shows (UEP-83). `null` for somebody who may
 * not export, so the button is not there.
 *
 * @param {() => { url: string, body?: object, params?: object, name: string }} requestOf
 * @returns {{ onExport?: () => Promise<void>, exporting: boolean }}
 */
export function useExport(requestOf) {
  const { user } = useAuth()
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const run = useCallback(async () => {
    const { url, body, params, name } = requestOf()
    const config = { params, responseType: 'blob' }
    setExporting(true)
    try {
      const res = await (body ? api.post(url, body, config) : api.get(url, config))
      saveBlob(res.data, filenameFrom(res.headers, name))
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err))
    } finally {
      setExporting(false)
    }
  }, [requestOf, toast])
  return { onExport: can(user, FEATURE.EXPORTS) ? run : undefined, exporting }
}

/** The request for one of the app's own lists, by the sites it shows. */
export const listExport = (key, rows) => ({
  url: `/drive-test/lists/${key}/export`,
  body: { work_item_ids: [...new Set(rows.map((row) => row.work_item_id))] },
  name: `${key}.xlsx`,
})
