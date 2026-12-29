// Explorer's read routes for a site's history and the files of its letters
// (UEP-81): everyone who may open the site may open them.
import api from '../../api/client'
import { filenameFrom, saveBlob } from '../../lib/download'

export const fetchHistory = (siteId) => api.get(`/explorer/sites/${siteId}/history`).then((r) => r.data)

/** The values Correct record can change, of one site or of many. */
export const fetchCorrection = (ids) => api.get('/explorer/corrections', { params: { ids } }).then((r) => r.data)
export const saveCorrection = (body) => api.post('/explorer/corrections', body)
/** Hold one file of a correction. `kind`: letter, or report with its `village`. */
export function uploadCorrectionFile(fields, onPercent) {
  const form = new FormData()
  Object.entries(fields).forEach(([name, value]) => form.append(name, value))
  return api.post('/explorer/corrections/files', form, {
    onUploadProgress: ({ loaded, total }) => { if (total) onPercent(Math.round((loaded / total) * 100)) },
  }).then((r) => r.data)
}
/** Shown in the browser when it can, else downloaded. */
export const letterFileUrl = (siteId, id) => `/api/v1/explorer/sites/${siteId}/letters/files/${id}`
export const reportFileUrl = (id) => `/api/v1/drive-tests/evidence/${id}/download`

async function save(path, params, fallback) {
  const r = await api.get(path, { params, responseType: 'blob' })
  saveBlob(r.data, filenameFrom(r.headers, fallback))
}

/** Where the file views read the letters of one site. */
export function letterFiles(siteId) {
  const base = `/explorer/sites/${siteId}/letters/files`
  return {
    fileUrl: (id) => letterFileUrl(siteId, id),
    fetchSheet: (id) => api.get(`${base}/${id}/sheet`).then((r) => r.data),
    fetchEmail: (id) => api.get(`${base}/${id}/email`).then((r) => r.data),
    attachmentUrl: (id, index) => `/api/v1${base}/${id}/email/attachments/${index}`,
    downloadEvidence: (file) => save(`${base}/${file.id}/download`, undefined, file.name),
    downloadAttachment: (id, a) => save(`${base}/${id}/email/attachments/${a.index}`, { download: true }, a.filename),
  }
}
