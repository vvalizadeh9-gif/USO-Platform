import { useRef, useState } from 'react'
import api from '../../api/client'
import { SHEET_TYPE, describeBlobError, filenameFrom, saveBlob, shareFile } from '../../lib/download'

const fileOf = ({ data, headers }, name) => new File([data], filenameFrom(headers, name), { type: data.type || SHEET_TYPE })

/**
 * The computer's Excel (or PDF), shared or saved.
 * @param {{ name: string, path?: string, params?: object, make?: () => Promise<{ blob: Blob, name: string }> }} source
 *   path: an endpoint of UEP; make: a file the phone builds itself (the map's PDF).
 * @returns {{ busy: boolean, error: string, ready: boolean, isOffline: boolean, share: () => void, save: () => void }}
 *   ready: the file is here but the press has expired; `share` shares it at once.
 */
export function useExport({ name, path, params, make }) {
  const [state, setState] = useState({ busy: false, error: '', ready: false, isOffline: false })
  const file = useRef(null)
  const build = async () => {
    if (make) {
      const made = await make()
      return new File([made.blob], made.name, { type: made.blob.type })
    }
    return fileOf(await api.get(path, { params, paramsSerializer: { indexes: null }, responseType: 'blob' }), name)
  }
  const run = async (hand) => {
    setState({ busy: true, error: '', ready: false, isOffline: false })
    try {
      file.current ??= await build()
      const isLate = (await hand(file.current)) === 'late'
      setState({ busy: false, error: '', ready: isLate, isOffline: false })
      if (!isLate) file.current = null
    } catch (error) {
      setState({ busy: false, error: await describeBlobError(error), ready: false, isOffline: Boolean(error?.isAxiosError && !error.response) })
    }
  }
  return {
    ...state,
    share: () => run(shareFile),
    save: () => run(async (made) => saveBlob(made, made.name)),
  }
}
