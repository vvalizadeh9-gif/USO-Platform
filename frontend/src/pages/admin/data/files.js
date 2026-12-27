import api from '../../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'

const MULTIPART = { 'Content-Type': 'multipart/form-data' }

/** POST one file, with the other fields of its form. `config` is axios's own:
 * `onUploadProgress`, `signal`. */
export async function sendFile(url, file, fields = {}, config = {}) {
  const form = new FormData()
  form.append('file', file)
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  return (await api.post(url, form, { ...config, headers: MULTIPART })).data
}

/** The next step of a file the server already holds (`upload`): the file is
 * not sent again. Without one, it is. */
export async function sendHeld(url, file, upload, config = {}) {
  if (!upload) return sendFile(url, file, {}, config)
  const form = new FormData()
  form.append('upload', upload)
  form.append('filename', file.name)
  return (await api.post(url, form, { ...config, headers: MULTIPART })).data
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
