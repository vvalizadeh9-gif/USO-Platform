import api from '../api/client'

/** A contractor's ZIP or RAR of one site, sent in parts (services/dt_site_zip). The
 * server's limit is MAX_SITE_ZIP_MB; a part is far under its body limit. */
export const SITE_ZIP_MAX_MB = 250
export const PART_BYTES = 8 * 1024 * 1024

/** Why a file cannot be a site's upload, or '' when it can. */
export function zipProblem(file) {
  if (!/\.(zip|rar)$/i.test(file.name)) return 'Not a ZIP or RAR file'
  return file.size > SITE_ZIP_MAX_MB * 1048576 ? `ZIP larger than ${SITE_ZIP_MAX_MB} MB` : ''
}

export const partCount = (file) => Math.max(1, Math.ceil(file.size / PART_BYTES))

const pathOf = (workItemId) => `/work-items/${workItemId}/site-zip`

/** Send part `n` of the file; answers with the name the server gives it. */
export function sendPart(workItemId, file, n, { signal, onProgress }) {
  const body = new FormData()
  body.append('file', file.slice(n * PART_BYTES, (n + 1) * PART_BYTES), 'part')
  return api.post(`${pathOf(workItemId)}/parts`, body, { signal, onUploadProgress: (e) => onProgress(e.loaded) }).then((r) => r.data.part)
}

/** Every part is there: the server puts them together and checks each village. */
export const checkZip = (workItemId, parts, { signal }) =>
  api.post(pathOf(workItemId), { parts }, { signal }).then((r) => r.data.villages)
