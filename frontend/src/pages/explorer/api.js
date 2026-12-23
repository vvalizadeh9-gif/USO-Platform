// Explorer's read routes for a site's history and the files of its letters
// (UEP-81): everyone who may open the site may open them.
import api from '../../api/client'
import { filenameFrom, saveBlob } from '../../lib/download'

export const fetchHistory = (siteId) => api.get(`/explorer/sites/${siteId}/history`).then((r) => r.data)

async function save(path, params, fallback) {
  const r = await api.get(path, { params, responseType: 'blob' })
  saveBlob(r.data, filenameFrom(r.headers, fallback))
}

/** Where the file views read the letters of one site. */
export function letterFiles(siteId) {
  const base = `/explorer/sites/${siteId}/letters/files`
  return {
    fileUrl: (id) => `/api/v1${base}/${id}`,
    fetchSheet: (id) => api.get(`${base}/${id}/sheet`).then((r) => r.data),
    fetchEmail: (id) => api.get(`${base}/${id}/email`).then((r) => r.data),
    attachmentUrl: (id, index) => `/api/v1${base}/${id}/email/attachments/${index}`,
    downloadEvidence: (file) => save(`${base}/${file.id}/download`, undefined, file.name),
    downloadAttachment: (id, a) => save(`${base}/${id}/email/attachments/${a.index}`, { download: true }, a.filename),
  }
}
