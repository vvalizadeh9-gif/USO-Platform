// The Acceptance app's endpoints (UEP-82), in one place: results, filling by
// letter, history, validation, recoveries and the letters' files.
import api from '../../api/client'
import { csrfHeaders } from '../../lib/csrf'
import { filenameFrom, saveBlob } from '../../lib/download'

const BASE = '/acceptance'
const WORK = `${BASE}/my-work`

const get = (path, params) => api.get(path, { params }).then((r) => r.data)
const post = (path, body) => api.post(path, body).then((r) => r.data)

// ---- Results and My basket ----
/** One authority's villages with their status, reason, owner and recovery. */
export const fetchVillages = (params) => get(`${BASE}/inbox`, { ...params, view: 'villages' })
/** The authority's reasons with their owners, and who may own a village. */
export const fetchReasons = (authority) => get(`${BASE}/categories`, { authority })
export const fetchStory = (villageId, authority) => get(`${BASE}/cases/${villageId}/history`, { authority })
/** A letter, a recovery or a comment, on one village or many. */
export const saveUpdate = (body) => post(`${BASE}/cases/update`, body)
/** Another reason or owner for a rejected village. */
export const saveOwner = (caseId, body) => post(`${BASE}/cases/${caseId}/basket`, body)

// ---- Fill by letter ----
const LINES_AT_ONCE = 500
/** Pasted lines (site ID-village ID) as villages, and the refused ones with why. */
export async function resolveLines(authority, lines) {
  const out = { villages: [], refused: [] }
  for (let i = 0; i < lines.length; i += LINES_AT_ONCE) {
    const part = await post(`${BASE}/villages/resolve`, { authority, lines: lines.slice(i, i + LINES_AT_ONCE) })
    out.villages.push(...part.villages)
    out.refused.push(...part.refused)
  }
  return out
}

/** A file of a letter or a recovery, through the evidence store. */
export function uploadScan(file, onPercent) {
  const form = new FormData()
  form.append('file', file)
  return api.post(`${BASE}/scans`, form, {
    onUploadProgress: ({ loaded, total }) => { if (total) onPercent?.(Math.round((loaded / total) * 100)) },
  }).then((r) => r.data)
}

// ---- History ----
/** Who did what on a village, with both authorities, oldest first. */
export const fetchJourney = (villageId) => get(`${BASE}/villages/${villageId}/journey`)
/** What one person did, newest first; and everybody who did something. */
export const fetchActions = (params) => get(`${BASE}/actions`, params)
export const fetchPeople = (authority) => get(`${BASE}/people`, { authority })
export const fetchFilings = (params) => get(`${BASE}/filings`, params)
/** Another result, letter, reason or comment for a confirmed filing. */
export const sendCorrection = (submissionId, body) => post(`${BASE}/filings/${submissionId}/correct`, body)
export const fetchFiling = (submissionId) => get(`${BASE}/filings/${submissionId}`)

// ---- Export ----
/** One row per village; it takes the filters of the list it is pressed on. */
export const VILLAGES_FILE = `${BASE}/village-list/export.xlsx`

// ---- Validation ----
export const REVIEW_LETTERS = `${BASE}/letters/review`
export const REVIEW_RECOVERIES = `${BASE}/recoveries/review`
export const fetchChecks = (params) => get(`${WORK}/validation/villages`, params)
/** A decision over many villages; `path` is one of the two above. */
export const sendReview = (path, body) => post(path, body)

/** Send a request the page is about to lose: a held decision when the tab is
 * closing. `keepalive` lets it outlive the page; axios cannot. */
export function sendNow(path, body) {
  return fetch(`/api/v1${path}`, {
    method: 'POST',
    keepalive: true,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...csrfHeaders('post') },
    body: JSON.stringify(body),
  })
}

// ---- Files ----
/** The address a PDF or a picture is shown from. */
export const evidenceUrl = (id) => `/api/v1${WORK}/evidence/${id}`
/** The address of an email's own file. */
export const attachmentUrl = (id, index) => `/api/v1${WORK}/evidence/${id}/email/attachments/${index}`
/** The parsed email: headers, plain text and files. Never its HTML. */
export const fetchEmail = (id) => get(`${WORK}/evidence/${id}/email`)
/** The first sheet of an Excel file as rows. */
export const fetchSheet = (id) => get(`${WORK}/evidence/${id}/sheet`)

async function save(path, params, fallback) {
  const r = await api.get(path, { params, responseType: 'blob' })
  saveBlob(r.data, filenameFrom(r.headers, fallback))
}

export const downloadEvidence = (file) => save(`${WORK}/evidence/${file.id}/download`, undefined, file.filename)
export const downloadAttachment = (id, file) => save(`${WORK}/evidence/${id}/email/attachments/${file.index}`, { download: true }, file.filename)
export const downloadRecoveryFile = (eventId, file) => save(`${BASE}/recoveries/${eventId}/files/${file.index}`, undefined, file.filename)
