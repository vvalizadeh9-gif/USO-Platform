import api from '../../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'

/** POST one file, with the other fields of its form. */
export async function sendFile(url, file, fields = {}) {
  const form = new FormData()
  form.append('file', file)
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  return (await api.post(url, form, { headers: { 'Content-Type': 'multipart/form-data' } })).data
}

/** GET a file and hand it to the browser; a refusal says why. */
export async function getFile(url, name, params) {
  try {
    const r = await api.get(url, { params, responseType: 'blob' })
    saveBlob(r.data, filenameFrom(r.headers, name))
  } catch (err) {
    throw new Error(await describeBlobError(err), { cause: err })
  }
}
